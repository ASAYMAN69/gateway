import { Router, type Request, type Response } from "express";
import type Anthropic from "@anthropic-ai/sdk";
import type OpenAI from "openai";
import {
  anthropicRequestToOpenAI,
  createAnthropicClient,
  openAIResponseToAnthropic,
  resolveTarget,
  streamOpenAIToAnthropicSSE,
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

async function createOpenAIStreamWithUsage(
  provider: ProviderConfig,
  params: OpenAI.Chat.ChatCompletionCreateParams
): Promise<AsyncIterable<OpenAI.Chat.ChatCompletionChunk>> {
  try {
    return await withOpenAIProvider(provider, (client) =>
      client.chat.completions.create({
        ...params,
        stream: true,
        stream_options: params.stream_options ?? { include_usage: true },
      })
    );
  } catch (err) {
    const msg = String((err as { message?: string })?.message ?? "").toLowerCase();
    const status = (err as { status?: number })?.status;
    if (status === 400 && msg.includes("stream_options") && !params.stream_options) {
      return await withOpenAIProvider(provider, (client) =>
        client.chat.completions.create({ ...params, stream: true })
      );
    }
    throw err;
  }
}

export function createAnthropicRouter(
  config: GatewayConfig,
  validationResults?: Map<ProviderId, ProviderValidationResult>,
  usageTracker?: UsageTracker
): Router {
  const router = Router();

  router.post("/messages", async (req: Request, res: Response) => {
    const body = req.body as Anthropic.MessageCreateParams;
    const headerProvider =
      typeof req.headers["x-provider"] === "string" ? req.headers["x-provider"] : undefined;
    const { provider, model } = resolveTarget(config, body?.model, headerProvider);
    if (!ensureProviderActive(req, res, provider.id, validationResults)) return;

    try {
      if (provider.type === "anthropic") {
        const client = createAnthropicClient(provider);
        const upstreamBody = { ...body, model };

        if (body.stream) {
          const stream = await client.messages.create({ ...upstreamBody, stream: true });
          initSSE(res);
          let inputTokens = 0;
          let outputTokens = 0;
          for await (const event of stream) {
            if (event.type === "message_start") {
              inputTokens = event.message.usage?.input_tokens ?? inputTokens;
            } else if (event.type === "message_delta") {
              outputTokens = event.usage?.output_tokens ?? outputTokens;
            }
            if (res.writableEnded) break;
            res.write(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`);
          }
          usageTracker?.record({ provider: provider.id, inputTokens, outputTokens });
          if (!res.writableEnded) res.end();
          return;
        }

        const msg = await client.messages.create({ ...upstreamBody, stream: false });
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
        const stream = await createOpenAIStreamWithUsage(provider, openaiReq);
        initSSE(res);
        let inputTokens = 0;
        let outputTokens = 0;
        await streamOpenAIToAnthropicSSE(stream, body.model || model, (eventName, data) => {
          if (eventName === "message_delta") {
            const u = (data as { usage?: { input_tokens?: number; output_tokens?: number } }).usage;
            inputTokens = u?.input_tokens ?? inputTokens;
            outputTokens = u?.output_tokens ?? outputTokens;
          }
          if (res.writableEnded) return;
          res.write(`event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`);
        });
        usageTracker?.record({ provider: provider.id, inputTokens, outputTokens });
        if (!res.writableEnded) res.end();
        return;
      }

      const completion = await withOpenAIProvider(provider, (client) =>
        client.chat.completions.create({ ...openaiReq, stream: false })
      );
      const converted = openAIResponseToAnthropic(completion, body.model || model);
      usageTracker?.record({
        provider: provider.id,
        inputTokens: converted.usage?.input_tokens,
        outputTokens: converted.usage?.output_tokens,
      });
      res.json(converted);
    } catch (err) {
      usageTracker?.record({ provider: provider.id, error: true });
      sendUpstreamError(req, res, err);
    }
  });

  router.post("/messages/count_tokens", async (req: Request, res: Response) => {
    const body = req.body as Anthropic.Messages.MessageCountTokensParams;
    const headerProvider =
      typeof req.headers["x-provider"] === "string" ? req.headers["x-provider"] : undefined;
    const { provider, model } = resolveTarget(config, body?.model, headerProvider);

    try {
      const providerActive = validationResults?.get(provider.id)?.active ?? true;
      if (provider.type === "anthropic" && provider.apiKey && providerActive) {
        const client = createAnthropicClient(provider);
        const count = await client.messages.countTokens({ ...body, model });
        res.json(count);
        return;
      }

      const serialized = JSON.stringify({
        system: body.system ?? "",
        messages: body.messages ?? [],
        tools: body.tools ?? [],
      });
      res.json({
        input_tokens: Math.max(1, Math.ceil(serialized.length / 4)),
      });
    } catch (err) {
      sendUpstreamError(req, res, err);
    }
  });

  return router;
}
