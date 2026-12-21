import { Router, type Request, type Response } from "express";
import type OpenAI from "openai";
import {
  anthropicResponseToOpenAI,
  createAnthropicClient,
  isTransientError,
  openAIRequestToAnthropic,
  resolveTarget,
  streamAnthropicToOpenAISSE,
  withOpenAIProvider,
  type GatewayConfig,
  type ProviderConfig,
  type ProviderId,
  type ProviderValidationResult,
} from "@gateway/shared";
import { ensureProviderActive, sendUpstreamError } from "../middleware/auth.js";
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
  return status === 400 && msg.includes("stream_options");
}

async function createOpenAIStreamWithUsage(
  provider: ProviderConfig,
  params: OpenAI.Chat.ChatCompletionCreateParams
): Promise<AsyncIterable<OpenAI.Chat.ChatCompletionChunk>> {
  const withUsage: OpenAI.Chat.ChatCompletionCreateParamsStreaming = {
    ...params,
    stream: true,
    stream_options: params.stream_options ?? { include_usage: true },
  };
  try {
    return await withOpenAIProvider(provider, (client) =>
      client.chat.completions.create(withUsage)
    );
  } catch (err) {
    if (!params.stream_options && isStreamOptionsUnsupported(err)) {
      return await withOpenAIProvider(provider, (client) =>
        client.chat.completions.create({ ...params, stream: true })
      );
    }
    throw err;
  }
}

function getFailoverProviders(
  config: GatewayConfig,
  primaryId: ProviderId,
  pinned: boolean,
  validationResults?: Map<ProviderId, ProviderValidationResult>
): ProviderConfig[] {
  if (!config.providerFailover || pinned) return [];
  return Object.values(config.providers).filter((p) => {
    if (p.id === primaryId) return false;
    if (validationResults) return Boolean(validationResults.get(p.id)?.active);
    return Boolean(p.apiKey || p.anonymousFallback);
  });
}

export function createOpenAIRouter(
  config: GatewayConfig,
  validationResults?: Map<ProviderId, ProviderValidationResult>,
  usageTracker?: UsageTracker
): Router {
  const router = Router();

  router.post("/chat/completions", async (req: Request, res: Response) => {
    const body = req.body as OpenAI.Chat.ChatCompletionCreateParams;
    const headerProvider =
      typeof req.headers["x-provider"] === "string" ? req.headers["x-provider"] : undefined;
    const target = resolveTarget(config, body?.model, headerProvider);
    if (!ensureProviderActive(req, res, target.provider.id, validationResults)) return;

    const candidates = [
      target.provider,
      ...getFailoverProviders(config, target.provider.id, target.pinned, validationResults),
    ];

    let lastErr: unknown;
    for (let i = 0; i < candidates.length; i += 1) {
      const provider = candidates[i];
      const model = i === 0 ? target.model : body.model || config.defaultModel;

      try {
        if (provider.type === "anthropic") {
          const client = createAnthropicClient(provider);
          const anthropicReq = openAIRequestToAnthropic(body, model);

          if (body.stream) {
            const stream = await client.messages.create({ ...anthropicReq, stream: true });
            initSSE(res);
            let inputTokens = 0;
            let outputTokens = 0;
            await streamAnthropicToOpenAISSE(stream, body.model || model, (chunk) => {
              if (chunk !== "[DONE]" && chunk.usage) {
                inputTokens = chunk.usage.prompt_tokens ?? inputTokens;
                outputTokens = chunk.usage.completion_tokens ?? outputTokens;
              }
              if (res.writableEnded) return;
              res.write(
                chunk === "[DONE]" ? "data: [DONE]\n\n" : `data: ${JSON.stringify(chunk)}\n\n`
              );
            });
            usageTracker?.record({ provider: provider.id, inputTokens, outputTokens });
            res.end();
            return;
          }

          const response = await client.messages.create({ ...anthropicReq, stream: false });
          const converted = anthropicResponseToOpenAI(response, body.model || model);
          usageTracker?.record({
            provider: provider.id,
            inputTokens: converted.usage?.prompt_tokens,
            outputTokens: converted.usage?.completion_tokens,
          });
          res.json(converted);
          return;
        }

        const upstreamParams: OpenAI.Chat.ChatCompletionCreateParams = {
          ...body,
          model,
        };

        if (body.stream) {
          const stream = await createOpenAIStreamWithUsage(provider, upstreamParams);
          initSSE(res);
          let inputTokens = 0;
          let outputTokens = 0;
          for await (const chunk of stream) {
            if (chunk.usage) {
              inputTokens = chunk.usage.prompt_tokens ?? inputTokens;
              outputTokens = chunk.usage.completion_tokens ?? outputTokens;
            }
            if (res.writableEnded) break;
            res.write(`data: ${JSON.stringify(chunk)}\n\n`);
          }
          usageTracker?.record({ provider: provider.id, inputTokens, outputTokens });
          if (!res.writableEnded) {
            res.write("data: [DONE]\n\n");
            res.end();
          }
          return;
        }

        const completion = await withOpenAIProvider(provider, (client) =>
          client.chat.completions.create({ ...upstreamParams, stream: false })
        );
        usageTracker?.record({
          provider: provider.id,
          inputTokens: completion.usage?.prompt_tokens,
          outputTokens: completion.usage?.completion_tokens,
        });
        res.json(completion);
        return;
      } catch (err) {
        lastErr = err;
        usageTracker?.record({ provider: provider.id, error: true });
        if (!res.headersSent && i < candidates.length - 1 && isTransientError(err)) {
          continue;
        }
        sendUpstreamError(req, res, err);
        return;
      }
    }

    sendUpstreamError(req, res, lastErr);
  });

  // Legacy OpenAI /v1/completions endpoint (tries native /completions, falls back to chat/completions adapter)
  router.post("/completions", async (req: Request, res: Response) => {
    const body = req.body as OpenAI.Completions.CompletionCreateParams;
    const headerProvider =
      typeof req.headers["x-provider"] === "string" ? req.headers["x-provider"] : undefined;
    const { provider, model } = resolveTarget(config, body?.model, headerProvider);
    if (!ensureProviderActive(req, res, provider.id, validationResults)) return;
    const promptText = Array.isArray(body.prompt)
      ? body.prompt.join("\n")
      : String(body.prompt ?? "");

    try {
      if (provider.type === "openai-compatible") {
        try {
          if (body.stream) {
            const stream = await withOpenAIProvider(provider, (client) =>
              client.completions.create({ ...body, model, stream: true })
            );
            initSSE(res);
            let inputTokens = 0;
            let outputTokens = 0;
            for await (const chunk of stream) {
              if (chunk.usage) {
                inputTokens = chunk.usage.prompt_tokens ?? inputTokens;
                outputTokens = chunk.usage.completion_tokens ?? outputTokens;
              }
              if (res.writableEnded) break;
              res.write(`data: ${JSON.stringify(chunk)}\n\n`);
            }
            usageTracker?.record({ provider: provider.id, inputTokens, outputTokens });
            if (!res.writableEnded) {
              res.write("data: [DONE]\n\n");
              res.end();
            }
            return;
          }

          const result = await withOpenAIProvider(provider, (client) =>
            client.completions.create({ ...body, model, stream: false })
          );
          usageTracker?.record({
            provider: provider.id,
            inputTokens: result.usage?.prompt_tokens,
            outputTokens: result.usage?.completion_tokens,
          });
          res.json(result);
          return;
        } catch (nativeErr) {
          const errObj = nativeErr as { status?: number; message?: string };
          const status = errObj?.status;
          const isUnsupportedPath =
            status === 404 ||
            status === 405 ||
            status === 501 ||
            (status === 400 && String(errObj?.message ?? "").toLowerCase().includes("invalid path"));
          if (!isUnsupportedPath) {
            throw nativeErr;
          }
          // Fall through to chat/completions adapter when provider lacks /completions
        }
      }

      const chatReq: OpenAI.Chat.ChatCompletionCreateParams = {
        model,
        messages: [{ role: "user", content: promptText }],
        max_tokens: body.max_tokens ?? 256,
        temperature: body.temperature ?? undefined,
        top_p: body.top_p ?? undefined,
        stop: body.stop ?? undefined,
        stream: Boolean(body.stream),
      };

      if (body.stream) {
        const stream = await createOpenAIStreamWithUsage(provider, chatReq);
        initSSE(res);
        let inputTokens = 0;
        let outputTokens = 0;
        for await (const chunk of stream) {
          if (res.writableEnded) break;
          if (chunk.usage) {
            inputTokens = chunk.usage.prompt_tokens ?? inputTokens;
            outputTokens = chunk.usage.completion_tokens ?? outputTokens;
          }
          const choice = chunk.choices?.[0];
          const adapted: Record<string, unknown> = {
            id: chunk.id,
            object: "text_completion",
            created: chunk.created,
            model: body.model || chunk.model,
            choices: [
              {
                text: choice?.delta?.content ?? "",
                index: 0,
                logprobs: null,
                finish_reason: choice?.finish_reason ?? null,
              },
            ],
          };
          if (chunk.usage) {
            adapted.usage = chunk.usage;
          }
          res.write(`data: ${JSON.stringify(adapted)}\n\n`);
        }
        usageTracker?.record({ provider: provider.id, inputTokens, outputTokens });
        if (!res.writableEnded) {
          res.write("data: [DONE]\n\n");
          res.end();
        }
        return;
      }

      const chatRes = await withOpenAIProvider(provider, (client) =>
        client.chat.completions.create({ ...chatReq, stream: false })
      );
      const first = chatRes.choices[0];
      usageTracker?.record({
        provider: provider.id,
        inputTokens: chatRes.usage?.prompt_tokens,
        outputTokens: chatRes.usage?.completion_tokens,
      });
      res.json({
        id: chatRes.id,
        object: "text_completion",
        created: chatRes.created,
        model: body.model || chatRes.model,
        choices: [
          {
            text: first?.message?.content ?? "",
            index: 0,
            logprobs: null,
            finish_reason: first?.finish_reason ?? "stop",
          },
        ],
        usage: chatRes.usage,
      });
    } catch (err) {
      usageTracker?.record({ provider: provider.id, error: true });
      sendUpstreamError(req, res, err);
    }
  });

  router.post("/embeddings", async (req: Request, res: Response) => {
    const body = req.body as OpenAI.Embeddings.EmbeddingCreateParams;
    const headerProvider =
      typeof req.headers["x-provider"] === "string" ? req.headers["x-provider"] : undefined;
    const { provider, model } = resolveTarget(config, body?.model, headerProvider);
    if (!ensureProviderActive(req, res, provider.id, validationResults)) return;

    try {
      if (provider.type !== "openai-compatible") {
        sendUpstreamError(
          req,
          res,
          { status: 400, message: `Provider ${provider.id} does not support embeddings` },
          400
        );
        return;
      }
      const embeddings = await withOpenAIProvider(provider, (client) =>
        client.embeddings.create({ ...body, model })
      );
      usageTracker?.record({
        provider: provider.id,
        inputTokens: embeddings.usage?.prompt_tokens,
      });
      res.json(embeddings);
    } catch (err) {
      usageTracker?.record({ provider: provider.id, error: true });
      sendUpstreamError(req, res, err);
    }
  });

  return router;
}
