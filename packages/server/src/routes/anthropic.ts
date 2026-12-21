import { Router, type Request, type Response } from "express";
import type Anthropic from "@anthropic-ai/sdk";
import type OpenAI from "openai";
import {
  anthropicRequestToOpenAI,
  isTransientError,
  openAIResponseToAnthropic,
  resolveTarget,
  streamOpenAIToAnthropicSSE,
  withAnthropicProvider,
  withOpenAIProvider,
  type GatewayConfig,
  type ProviderConfig,
  type ProviderId,
  type ProviderValidationResult,
} from "@gateway/shared";
import {
  attachDisconnectAbort,
  ensureProviderActive,
  sendUpstreamError,
} from "../middleware/auth.js";
import type { ModelCache } from "../services/modelCache.js";
import type { UsageTracker } from "../services/usageTracker.js";

function initSSE(res: Response): void {
  res.status(200);
  res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders();
}

function isStreamOptionsUnsupported(err: unknown): boolean {
  const msg = String((err as { message?: string })?.message ?? "").toLowerCase();
  const status = (err as { status?: number })?.status;
  return (
    (status === 400 || status === 422) &&
    (msg.includes("stream_options") || msg.includes("include_usage"))
  );
}

async function createOpenAIStreamWithUsage(
  provider: ProviderConfig,
  params: OpenAI.Chat.ChatCompletionCreateParams,
  options?: {
    validationResults?: Map<ProviderId, ProviderValidationResult>;
    signal?: AbortSignal;
  }
): Promise<AsyncIterable<OpenAI.Chat.ChatCompletionChunk>> {
  try {
    return await withOpenAIProvider(
      provider,
      (client) =>
        client.chat.completions.create(
          {
            ...params,
            stream: true,
            stream_options: params.stream_options ?? { include_usage: true },
          },
          { signal: options?.signal }
        ),
      options
    );
  } catch (err) {
    if (!params.stream_options && isStreamOptionsUnsupported(err)) {
      return await withOpenAIProvider(
        provider,
        (client) =>
          client.chat.completions.create({ ...params, stream: true }, { signal: options?.signal }),
        options
      );
    }
    throw err;
  }
}

async function getFailoverCandidates(
  config: GatewayConfig,
  primaryId: ProviderId,
  requestedModel: string,
  pinned: boolean,
  validationResults?: Map<ProviderId, ProviderValidationResult>,
  modelCache?: ModelCache
): Promise<Array<{ provider: ProviderConfig; model: string }>> {
  if (!config.providerFailover || pinned) return [];

  const candidates: Array<{ provider: ProviderConfig; model: string }> = [];
  for (const p of Object.values(config.providers)) {
    if (p.id === primaryId) continue;
    const isActive =
      validationResults && validationResults.size > 0
        ? Boolean(validationResults.get(p.id)?.active)
        : Boolean(p.apiKey || p.anonymousFallback);
    if (!isActive) continue;

    if (modelCache) {
      const models = await modelCache.getProviderModels(p.id);
      const exact = models.find((m) => m.id === requestedModel);
      if (exact) candidates.push({ provider: p, model: exact.id });
    } else if (p.id === "kilo" || p.id === "openrouter") {
      candidates.push({ provider: p, model: requestedModel });
    }
  }
  return candidates;
}

export function createAnthropicRouter(
  config: GatewayConfig,
  validationResults?: Map<ProviderId, ProviderValidationResult>,
  usageTracker?: UsageTracker,
  modelCache?: ModelCache
): Router {
  const router = Router();

  router.post("/messages", async (req: Request, res: Response) => {
    const body = req.body as Anthropic.MessageCreateParams | undefined;
    if (!body || !Array.isArray(body.messages) || body.messages.length === 0) {
      sendUpstreamError(
        req,
        res,
        { status: 400, message: "Request body must include a non-empty 'messages' array" },
        400
      );
      return;
    }

    const headerProvider =
      typeof req.headers["x-provider"] === "string" ? req.headers["x-provider"] : undefined;
    const target = resolveTarget(config, body.model, headerProvider);
    if (!ensureProviderActive(req, res, target.provider.id, validationResults)) return;

    const { signal, cleanup } = attachDisconnectAbort(res);
    const failover = await getFailoverCandidates(
      config,
      target.provider.id,
      target.model,
      target.pinned,
      validationResults,
      modelCache
    );
    const candidates = [{ provider: target.provider, model: target.model }, ...failover];

    let lastErr: unknown;
    try {
      for (let i = 0; i < candidates.length; i += 1) {
        const { provider, model } = candidates[i];

        try {
          if (provider.type === "anthropic") {
            const upstreamBody = { ...body, model };

            if (body.stream) {
              const stream = await withAnthropicProvider(
                provider,
                (client) =>
                  client.messages.create({ ...upstreamBody, stream: true }, { signal }),
                { validationResults, signal }
              );
              initSSE(res);
              let inputTokens = 0;
              let outputTokens = 0;
              for await (const event of stream) {
                if (event.type === "message_start") {
                  inputTokens = event.message.usage?.input_tokens ?? inputTokens;
                } else if (event.type === "message_delta") {
                  outputTokens = event.usage?.output_tokens ?? outputTokens;
                }
                if (signal.aborted || res.writableEnded) break;
                res.write(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`);
              }
              usageTracker?.record({ provider: provider.id, inputTokens, outputTokens });
              if (!signal.aborted && !res.writableEnded) res.end();
              return;
            }

            const msg = await withAnthropicProvider(
              provider,
              (client) =>
                client.messages.create({ ...upstreamBody, stream: false }, { signal }),
              { validationResults, signal }
            );
            usageTracker?.record({
              provider: provider.id,
              inputTokens: msg.usage?.input_tokens,
              outputTokens: msg.usage?.output_tokens,
            });
            res.json(msg);
            return;
          }

          // OpenAI-compatible upstream (Kilo, OpenRouter, etc.)
          const openaiReq = anthropicRequestToOpenAI(body, model);

          if (body.stream) {
            const stream = await createOpenAIStreamWithUsage(provider, openaiReq, {
              validationResults,
              signal,
            });
            initSSE(res);
            let inputTokens = 0;
            let outputTokens = 0;
            await streamOpenAIToAnthropicSSE(stream, body.model || model, (eventName, data) => {
              if (eventName === "message_delta") {
                const u = (data as { usage?: { input_tokens?: number; output_tokens?: number } })
                  .usage;
                inputTokens = u?.input_tokens ?? inputTokens;
                outputTokens = u?.output_tokens ?? outputTokens;
              }
              if (signal.aborted || res.writableEnded) return;
              res.write(`event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`);
            });
            usageTracker?.record({ provider: provider.id, inputTokens, outputTokens });
            if (!signal.aborted && !res.writableEnded) res.end();
            return;
          }

          const completion = await withOpenAIProvider(
            provider,
            (client) =>
              client.chat.completions.create({ ...openaiReq, stream: false }, { signal }),
            { validationResults, signal }
          );
          const converted = openAIResponseToAnthropic(completion, body.model || model);
          usageTracker?.record({
            provider: provider.id,
            inputTokens: converted.usage?.input_tokens,
            outputTokens: converted.usage?.output_tokens,
          });
          res.json(converted);
          return;
        } catch (err) {
          lastErr = err;
          if (signal.aborted) return;
          usageTracker?.record({ provider: provider.id, error: true });
          if (!res.headersSent && i < candidates.length - 1 && isTransientError(err)) {
            continue;
          }
          sendUpstreamError(req, res, err);
          return;
        }
      }

      sendUpstreamError(req, res, lastErr);
    } finally {
      cleanup();
    }
  });

  router.post("/messages/count_tokens", async (req: Request, res: Response) => {
    const body = req.body as Anthropic.Messages.MessageCountTokensParams | undefined;
    if (!body || !Array.isArray(body.messages)) {
      sendUpstreamError(
        req,
        res,
        { status: 400, message: "Request body must include 'messages' array" },
        400
      );
      return;
    }

    const headerProvider =
      typeof req.headers["x-provider"] === "string" ? req.headers["x-provider"] : undefined;
    const { provider, model } = resolveTarget(config, body.model, headerProvider);
    if (!ensureProviderActive(req, res, provider.id, validationResults)) return;

    const { signal, cleanup } = attachDisconnectAbort(res);
    try {
      if (provider.type === "anthropic" && provider.apiKey) {
        const count = await withAnthropicProvider(
          provider,
          (client) => client.messages.countTokens({ ...body, model }, { signal }),
          { validationResults, signal }
        );
        usageTracker?.record({ provider: provider.id });
        res.json(count);
        return;
      }

      const serialized = JSON.stringify({
        system: body.system ?? "",
        messages: body.messages ?? [],
        tools: body.tools ?? [],
      });
      usageTracker?.record({ provider: provider.id });
      res.json({
        input_tokens: Math.max(1, Math.ceil(serialized.length / 4)),
      });
    } catch (err) {
      if (signal.aborted) return;
      usageTracker?.record({ provider: provider.id, error: true });
      sendUpstreamError(req, res, err);
    } finally {
      cleanup();
    }
  });

  return router;
}
