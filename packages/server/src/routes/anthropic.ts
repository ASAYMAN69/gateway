import { Router, type Request, type Response } from "express";
import type Anthropic from "@anthropic-ai/sdk";
import {
  resolveTarget,
  withAnthropicProvider,
  type GatewayConfig,
  type ProviderId,
  type ProviderValidationResult,
} from "@gateway/shared";
import {
  attachDisconnectAbort,
  ensureProviderActive,
  sendUpstreamError,
} from "../middleware/auth.js";
import { handleUnifiedChat } from "../services/chatHandler.js";
import type { ModelCache } from "../services/modelCache.js";
import type { ProviderValidationQueue } from "../services/providerValidator.js";
import type { UsageTracker } from "../services/usageTracker.js";

export function createAnthropicRouter(
  config: GatewayConfig,
  validationResults?: Map<ProviderId, ProviderValidationResult>,
  usageTracker?: UsageTracker,
  modelCache?: ModelCache,
  validationQueue?: ProviderValidationQueue
): Router {
  const router = Router();

  router.post("/messages", (req: Request, res: Response) =>
    handleUnifiedChat(req, res, {
      config,
      defaultFormat: "anthropic",
      validationResults,
      validationQueue,
      usageTracker,
      modelCache,
    })
  );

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
    if (validationQueue?.isPending(provider.id)) {
      await validationQueue.waitForProvider(provider.id);
    }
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
