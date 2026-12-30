import { Router, type Request, type Response } from "express";
import type OpenAI from "openai";
import {
  resolveTarget,
  withOpenAIProvider,
  type GatewayConfig,
  type ProviderId,
  type ProviderValidationResult,
} from "@gateway/shared";
import { handleUnifiedChat } from "../../services/chatHandler.js";
import type { ModelCache } from "../../services/modelCache.js";
import type { ProviderValidationQueue } from "../../services/providerValidator.js";
import type { UsageTracker } from "../../services/usageTracker.js";
import { completionsHandler, type CompletionsHandlerDeps } from "./completionsHandler.js";
import { embeddingsHandler, type EmbeddingsHandlerDeps } from "./embeddingsHandler.js";

export interface OpenAIRouterDeps {
  config: GatewayConfig;
  validationResults?: Map<ProviderId, ProviderValidationResult>;
  usageTracker?: UsageTracker;
  modelCache?: ModelCache;
  validationQueue?: ProviderValidationQueue;
}

export function createOpenAIRouter(
  config: GatewayConfig,
  validationResults?: Map<ProviderId, ProviderValidationResult>,
  usageTracker?: UsageTracker,
  modelCache?: ModelCache,
  validationQueue?: ProviderValidationQueue
): Router {
  const router = Router();
  const deps: CompletionsHandlerDeps = {
    config,
    validationResults,
    usageTracker,
    validationQueue,
  };
  const embeddingsDeps: EmbeddingsHandlerDeps = { ...deps };

  router.post("/chat/completions", (req: Request, res: Response) =>
    handleUnifiedChat(req, res, {
      config,
      defaultFormat: "openai",
      validationResults,
      validationQueue,
      usageTracker,
      modelCache,
    })
  );

  // Legacy OpenAI /v1/completions endpoint (tries native /completions, falls back to chat/completions adapter)
  router.post("/completions", (req: Request, res: Response) =>
    completionsHandler(req, res, deps)
  );

  router.post("/embeddings", (req: Request, res: Response) =>
    embeddingsHandler(req, res, embeddingsDeps)
  );

  return router;
}