import { Router, type Request, type Response } from "express";
import type Anthropic from "@anthropic-ai/sdk";
import {
  anthropicRequestToOpenAI,
  createAnthropicClient,
  openAIResponseToAnthropic,
  resolveTarget,
  streamOpenAIToAnthropicSSE,
  withOpenAIProvider,
  type GatewayConfig,
  type ProviderId,
  type ProviderValidationResult,
} from "@gateway/shared";
import { ensureProviderActive, sendUpstreamError } from "../middleware/auth.js";

function initSSE(res: Response): void {
  res.status(200);
  res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders();
}

export function createAnthropicRouter(
  config: GatewayConfig,
  validationResults?: Map<ProviderId, ProviderValidationResult>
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
          initSSE(res);
          const stream = await client.messages.create({ ...upstreamBody, stream: true });
          for await (const event of stream) {
            if (res.writableEnded) break;
            res.write(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`);
          }
          if (!res.writableEnded) res.end();
          return;
        }

        const msg = await client.messages.create({ ...upstreamBody, stream: false });
        res.json(msg);
        return;
      }

      // OpenAI-compatible upstream (Kilo, OpenRouter, etc.)
      const openaiReq = anthropicRequestToOpenAI(body, model);

      if (body.stream) {
        initSSE(res);
        const stream = await withOpenAIProvider(provider, (client) =>
          client.chat.completions.create({ ...openaiReq, stream: true })
        );
        await streamOpenAIToAnthropicSSE(stream, body.model || model, (eventName, data) => {
          if (res.writableEnded) return;
          res.write(`event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`);
        });
        if (!res.writableEnded) res.end();
        return;
      }

      const completion = await withOpenAIProvider(provider, (client) =>
        client.chat.completions.create({ ...openaiReq, stream: false })
      );
      res.json(openAIResponseToAnthropic(completion, body.model || model));
    } catch (err) {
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
