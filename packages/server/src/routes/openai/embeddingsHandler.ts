import type { Request, Response } from "express";
import type OpenAI from "openai";
import {
  resolveTarget,
  withOpenAIProvider,
  type GatewayConfig,
  type ProviderId,
  type ProviderValidationResult,
} from "@gateway/shared";
import { attachDisconnectAbort, ensureProviderActive, sendUpstreamError } from "../../middleware/auth.js";
import type { ModelCache } from "../../services/modelCache.js";
import type { ProviderValidationQueue } from "../../services/providerValidator.js";
import type { UsageTracker } from "../../services/usageTracker.js";

export interface EmbeddingsHandlerDeps {
  config: GatewayConfig;
  validationResults?: Map<ProviderId, ProviderValidationResult>;
  usageTracker?: UsageTracker;
  validationQueue?: ProviderValidationQueue;
}

export async function embeddingsHandler(
  req: Request,
  res: Response,
  deps: EmbeddingsHandlerDeps
): Promise<void> {
  const { config, validationResults, usageTracker, validationQueue } = deps;
  const body = req.body as OpenAI.Embeddings.EmbeddingCreateParams | undefined;
  if (!body || body.input === undefined || body.input === null) {
    sendUpstreamError(
      req,
      res,
      { status: 400, message: "Request body must include 'input'" },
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
    if (provider.type !== "openai-compatible") {
      sendUpstreamError(
        req,
        res,
        { status: 400, message: `Provider ${provider.id} does not support embeddings` },
        400
      );
      return;
    }
    const embeddings = await withOpenAIProvider(
      provider,
      (client) => client.embeddings.create({ ...body, model }, { signal }),
      { validationResults, signal }
    );
    usageTracker?.record({
      provider: provider.id,
      inputTokens: embeddings.usage?.prompt_tokens,
    });
    res.json(embeddings);
  } catch (err) {
    if (signal.aborted) return;
    usageTracker?.record({ provider: provider.id, error: true });
    sendUpstreamError(req, res, err);
  } finally {
    cleanup();
  }
}