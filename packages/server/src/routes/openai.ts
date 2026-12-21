import { Router, type Request, type Response } from "express";
import type OpenAI from "openai";
import {
  anthropicResponseToOpenAI,
  createAnthropicClient,
  openAIRequestToAnthropic,
  resolveTarget,
  streamAnthropicToOpenAISSE,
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

export function createOpenAIRouter(
  config: GatewayConfig,
  validationResults?: Map<ProviderId, ProviderValidationResult>
): Router {
  const router = Router();

  router.post("/chat/completions", async (req: Request, res: Response) => {
    const body = req.body as OpenAI.Chat.ChatCompletionCreateParams;
    const headerProvider =
      typeof req.headers["x-provider"] === "string" ? req.headers["x-provider"] : undefined;
    const { provider, model } = resolveTarget(config, body?.model, headerProvider);
    if (!ensureProviderActive(req, res, provider.id, validationResults)) return;

    try {
      if (provider.type === "anthropic") {
        const client = createAnthropicClient(provider);
        const anthropicReq = openAIRequestToAnthropic(body, model);

        if (body.stream) {
          initSSE(res);
          const stream = await client.messages.create({ ...anthropicReq, stream: true });
          await streamAnthropicToOpenAISSE(stream, body.model || model, (chunk) => {
            if (res.writableEnded) return;
            res.write(
              chunk === "[DONE]" ? "data: [DONE]\n\n" : `data: ${JSON.stringify(chunk)}\n\n`
            );
          });
          res.end();
          return;
        }

        const response = await client.messages.create({ ...anthropicReq, stream: false });
        res.json(anthropicResponseToOpenAI(response, body.model || model));
        return;
      }

      // OpenAI-compatible upstream (Kilo, OpenRouter, OpenAI, DeepSeek, Groq, Mistral, Gemini)
      const upstreamParams: OpenAI.Chat.ChatCompletionCreateParams = {
        ...body,
        model,
      };

      if (body.stream) {
        initSSE(res);
        const stream = await withOpenAIProvider(provider, (client) =>
          client.chat.completions.create({ ...upstreamParams, stream: true })
        );
        for await (const chunk of stream) {
          if (res.writableEnded) break;
          res.write(`data: ${JSON.stringify(chunk)}\n\n`);
        }
        if (!res.writableEnded) {
          res.write("data: [DONE]\n\n");
          res.end();
        }
        return;
      }

      const completion = await withOpenAIProvider(provider, (client) =>
        client.chat.completions.create({ ...upstreamParams, stream: false })
      );
      res.json(completion);
    } catch (err) {
      sendUpstreamError(req, res, err);
    }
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
            for await (const chunk of stream) {
              if (res.writableEnded) break;
              res.write(`data: ${JSON.stringify(chunk)}\n\n`);
            }
            if (!res.writableEnded) {
              res.write("data: [DONE]\n\n");
              res.end();
            }
            return;
          }

          const result = await withOpenAIProvider(provider, (client) =>
            client.completions.create({ ...body, model, stream: false })
          );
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
        initSSE(res);
        const stream = await withOpenAIProvider(provider, (client) =>
          client.chat.completions.create({ ...chatReq, stream: true })
        );
        for await (const chunk of stream) {
          if (res.writableEnded) break;
          const choice = chunk.choices?.[0];
          const adapted = {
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
          res.write(`data: ${JSON.stringify(adapted)}\n\n`);
        }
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
      res.json(embeddings);
    } catch (err) {
      sendUpstreamError(req, res, err);
    }
  });

  return router;
}
