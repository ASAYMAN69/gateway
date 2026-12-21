import type { Request, Response } from "express";
import type Anthropic from "@anthropic-ai/sdk";
import type OpenAI from "openai";
import {
  anthropicRequestToOpenAI,
  anthropicResponseToOpenAI,
  isTransientError,
  openAIRequestToAnthropic,
  openAIResponseToAnthropic,
  resolveTarget,
  streamAnthropicToOpenAISSE,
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
import type { ModelCache } from "./modelCache.js";
import type { ProviderValidationQueue } from "./providerValidator.js";
import type { UsageTracker } from "./usageTracker.js";

export type ProtocolFormat = "openai" | "anthropic";

export function initSSE(res: Response): void {
  res.status(200);
  res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders();
}

export function isStreamOptionsUnsupported(err: unknown): boolean {
  const msg = String((err as { message?: string })?.message ?? "").toLowerCase();
  const status = (err as { status?: number })?.status;
  return (
    (status === 400 || status === 422) &&
    (msg.includes("stream_options") || msg.includes("include_usage"))
  );
}

export async function createOpenAIStreamWithUsage(
  provider: ProviderConfig,
  params: OpenAI.Chat.ChatCompletionCreateParams,
  options?: {
    validationResults?: Map<ProviderId, ProviderValidationResult>;
    signal?: AbortSignal;
  }
): Promise<AsyncIterable<OpenAI.Chat.ChatCompletionChunk>> {
  const withUsage: OpenAI.Chat.ChatCompletionCreateParamsStreaming = {
    ...params,
    stream: true,
    stream_options: params.stream_options ?? { include_usage: true },
  };
  try {
    return await withOpenAIProvider(
      provider,
      (client) => client.chat.completions.create(withUsage, { signal: options?.signal }),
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

/**
 * Detect whether an incoming chat/messages payload is formatted in Anthropic
 * style or OpenAI style so any endpoint can translate both request and response
 * cleanly to match the caller's protocol.
 */
export function detectRequestFormat(
  req: Request,
  body: Record<string, unknown>,
  defaultFormat: ProtocolFormat
): ProtocolFormat {
  let anthropicSignals = 0;
  let openaiSignals = 0;

  if (body.system !== undefined) anthropicSignals += 2;
  if (Array.isArray(body.stop_sequences)) anthropicSignals += 2;
  if (body.thinking !== undefined || body.output_config !== undefined || body.metadata !== undefined) {
    anthropicSignals += 2;
  }

  if (
    body.max_completion_tokens !== undefined ||
    body.response_format !== undefined ||
    body.stream_options !== undefined ||
    body.reasoning_effort !== undefined ||
    body.frequency_penalty !== undefined ||
    body.presence_penalty !== undefined ||
    body.seed !== undefined ||
    body.n !== undefined ||
    body.parallel_tool_calls !== undefined ||
    body.logit_bias !== undefined
  ) {
    openaiSignals += 2;
  }

  if (Array.isArray(body.tools)) {
    for (const tool of body.tools) {
      if (!tool || typeof tool !== "object") continue;
      const t = tool as Record<string, unknown>;
      if ("input_schema" in t && t.type !== "function") anthropicSignals += 2;
      if (t.type === "function" && "function" in t) openaiSignals += 2;
    }
  }

  if (typeof body.tool_choice === "string") {
    openaiSignals += 2;
  } else if (body.tool_choice && typeof body.tool_choice === "object") {
    const tcType = (body.tool_choice as { type?: unknown }).type;
    if (tcType === "function") openaiSignals += 2;
    else if (tcType === "any" || tcType === "tool" || tcType === "auto" || tcType === "none") {
      anthropicSignals += 2;
    }
  }

  if (Array.isArray(body.messages)) {
    for (const msg of body.messages) {
      if (!msg || typeof msg !== "object") continue;
      const m = msg as Record<string, unknown>;
      if (m.role === "system" || m.role === "developer" || m.role === "tool") {
        openaiSignals += 2;
      }
      if (Array.isArray(m.tool_calls) || m.tool_call_id !== undefined) {
        openaiSignals += 2;
      }
      if (Array.isArray(m.content)) {
        for (const part of m.content) {
          if (!part || typeof part !== "object") continue;
          const p = part as Record<string, unknown>;
          if (
            p.type === "tool_use" ||
            p.type === "tool_result" ||
            p.type === "document" ||
            (p.type === "image" && "source" in p)
          ) {
            anthropicSignals += 2;
          }
          if (p.type === "image_url" || p.type === "input_audio" || p.type === "file") {
            openaiSignals += 2;
          }
        }
      }
    }
  }

  if (anthropicSignals > 0 && openaiSignals === 0) return "anthropic";
  if (openaiSignals > 0 && anthropicSignals === 0) return "openai";

  if (defaultFormat === "openai" && req.headers["anthropic-version"]) {
    return "anthropic";
  }

  return defaultFormat;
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

export async function handleUnifiedChat(
  req: Request,
  res: Response,
  deps: {
    config: GatewayConfig;
    defaultFormat: ProtocolFormat;
    validationResults?: Map<ProviderId, ProviderValidationResult>;
    validationQueue?: ProviderValidationQueue;
    usageTracker?: UsageTracker;
    modelCache?: ModelCache;
  }
): Promise<void> {
  const { config, defaultFormat, validationResults, validationQueue, usageTracker, modelCache } =
    deps;
  const rawBody = req.body as Record<string, unknown> | undefined;

  if (!rawBody || !Array.isArray(rawBody.messages) || rawBody.messages.length === 0) {
    res.locals.responseFormat = defaultFormat;
    sendUpstreamError(
      req,
      res,
      { status: 400, message: "Request body must include a non-empty 'messages' array" },
      400
    );
    return;
  }

  const format = detectRequestFormat(req, rawBody, defaultFormat);
  res.locals.responseFormat = format;

  const requestedModel = typeof rawBody.model === "string" ? rawBody.model : undefined;
  const headerProvider =
    typeof req.headers["x-provider"] === "string" ? req.headers["x-provider"] : undefined;
  const target = resolveTarget(config, requestedModel, headerProvider);
  if (validationQueue?.isPending(target.provider.id)) {
    await validationQueue.waitForProvider(target.provider.id);
  }
  if (!ensureProviderActive(req, res, target.provider.id, validationResults)) return;

  const isStream = Boolean(rawBody.stream);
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
          const anthropicReq: Anthropic.MessageCreateParams =
            format === "openai"
              ? openAIRequestToAnthropic(
                  rawBody as unknown as OpenAI.Chat.ChatCompletionCreateParams,
                  model
                )
              : {
                  ...(rawBody as unknown as Anthropic.MessageCreateParams),
                  model,
                };

          if (isStream) {
            const stream = await withAnthropicProvider(
              provider,
              (client) => client.messages.create({ ...anthropicReq, stream: true }, { signal }),
              { validationResults, signal }
            );
            initSSE(res);
            let inputTokens = 0;
            let outputTokens = 0;

            if (format === "openai") {
              await streamAnthropicToOpenAISSE(stream, requestedModel || model, (chunk) => {
                if (chunk !== "[DONE]" && chunk.usage) {
                  inputTokens = chunk.usage.prompt_tokens ?? inputTokens;
                  outputTokens = chunk.usage.completion_tokens ?? outputTokens;
                }
                if (signal.aborted || res.writableEnded) return;
                res.write(
                  chunk === "[DONE]" ? "data: [DONE]\n\n" : `data: ${JSON.stringify(chunk)}\n\n`
                );
              });
            } else {
              for await (const event of stream) {
                if (event.type === "message_start") {
                  inputTokens = event.message.usage?.input_tokens ?? inputTokens;
                } else if (event.type === "message_delta") {
                  outputTokens = event.usage?.output_tokens ?? outputTokens;
                }
                if (signal.aborted || res.writableEnded) break;
                res.write(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`);
              }
            }

            usageTracker?.record({ provider: provider.id, inputTokens, outputTokens });
            if (!signal.aborted && !res.writableEnded) res.end();
            return;
          }

          const msg = await withAnthropicProvider(
            provider,
            (client) => client.messages.create({ ...anthropicReq, stream: false }, { signal }),
            { validationResults, signal }
          );
          usageTracker?.record({
            provider: provider.id,
            inputTokens: msg.usage?.input_tokens,
            outputTokens: msg.usage?.output_tokens,
          });
          res.json(
            format === "openai"
              ? anthropicResponseToOpenAI(msg, requestedModel || model)
              : msg
          );
          return;
        }

        // OpenAI-compatible upstream
        const openaiReq: OpenAI.Chat.ChatCompletionCreateParams =
          format === "anthropic"
            ? anthropicRequestToOpenAI(
                rawBody as unknown as Anthropic.MessageCreateParams,
                model
              )
            : {
                ...(rawBody as unknown as OpenAI.Chat.ChatCompletionCreateParams),
                model,
              };

        if (isStream) {
          const stream = await createOpenAIStreamWithUsage(provider, openaiReq, {
            validationResults,
            signal,
          });
          initSSE(res);
          let inputTokens = 0;
          let outputTokens = 0;

          if (format === "anthropic") {
            await streamOpenAIToAnthropicSSE(stream, requestedModel || model, (eventName, data) => {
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

          for await (const chunk of stream) {
            if (chunk.usage) {
              inputTokens = chunk.usage.prompt_tokens ?? inputTokens;
              outputTokens = chunk.usage.completion_tokens ?? outputTokens;
            }
            if (signal.aborted || res.writableEnded) break;
            res.write(`data: ${JSON.stringify(chunk)}\n\n`);
          }
          usageTracker?.record({ provider: provider.id, inputTokens, outputTokens });
          if (!signal.aborted && !res.writableEnded) {
            res.write("data: [DONE]\n\n");
            res.end();
          }
          return;
        }

        const completion = await withOpenAIProvider(
          provider,
          (client) =>
            client.chat.completions.create({ ...openaiReq, stream: false }, { signal }),
          { validationResults, signal }
        );
        usageTracker?.record({
          provider: provider.id,
          inputTokens: completion.usage?.prompt_tokens,
          outputTokens: completion.usage?.completion_tokens,
        });
        res.json(
          format === "anthropic"
            ? openAIResponseToAnthropic(completion, requestedModel || model)
            : completion
        );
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
}
