import { Router, type Request, type Response } from "express";
import type { CachedModel, GatewayConfig, ProviderId } from "@gateway/shared";
import { isAnthropicRequest, sendUpstreamError } from "../middleware/auth.js";
import type { ModelCache } from "../services/modelCache.js";

function toOpenAIModel(m: CachedModel) {
  return {
    id: m.id,
    object: "model",
    created: m.created,
    owned_by: m.ownedBy,
    provider: m.provider,
    sub_provider: m.subProvider,
    ...(m.contextLength !== undefined ? { context_length: m.contextLength } : {}),
    ...(m.maxOutputTokens !== undefined ? { max_output_tokens: m.maxOutputTokens } : {}),
    ...(m.supportedParameters ? { supported_parameters: m.supportedParameters } : {}),
    ...(m.pricing !== undefined ? { pricing: m.pricing } : {}),
    ...(m.isFree !== undefined ? { is_free: m.isFree } : {}),
  };
}

function toAnthropicModel(m: CachedModel) {
  return {
    id: m.id,
    type: "model",
    display_name: m.name,
    created_at: m.created ? new Date(m.created * 1000).toISOString() : "1970-01-01T00:00:00.000Z",
    provider: m.provider,
    sub_provider: m.subProvider,
    ...(m.contextLength !== undefined ? { context_length: m.contextLength } : {}),
    ...(m.maxOutputTokens !== undefined ? { max_output_tokens: m.maxOutputTokens } : {}),
  };
}

export function createCatalogHandler(modelCache: ModelCache) {
  return async (req: Request, res: Response): Promise<void> => {
    try {
      const provider = typeof req.query.provider === "string" ? req.query.provider : undefined;
      const subProvider =
        typeof req.query.subProvider === "string"
          ? req.query.subProvider
          : typeof req.query.sub_provider === "string"
            ? req.query.sub_provider
            : undefined;
      const q = typeof req.query.q === "string" ? req.query.q : undefined;

      const catalog = await modelCache.getCatalog({ provider, subProvider, q });
      res.json(catalog);
    } catch (err) {
      sendUpstreamError(req, res, err);
    }
  };
}

export function createModelsRouter(config: GatewayConfig, modelCache: ModelCache): Router {
  const router = Router();
  const catalogHandler = createCatalogHandler(modelCache);

  router.get("/catalog", catalogHandler);
  router.get("/models/catalog", catalogHandler);

  router.get("/models", async (req: Request, res: Response) => {
    const queryProvider = typeof req.query.provider === "string" ? req.query.provider : undefined;
    const headerProvider =
      typeof req.headers["x-provider"] === "string" ? req.headers["x-provider"] : undefined;
    const target = (queryProvider || headerProvider || config.defaultProvider).toLowerCase();

    try {
      let models: CachedModel[];
      if (target === "all") {
        const catalog = await modelCache.getCatalog();
        models = catalog.models;
      } else {
        const providerId = config.providers[target as ProviderId]
          ? (target as ProviderId)
          : config.defaultProvider;
        models = await modelCache.getProviderModels(providerId);
      }

      if (isAnthropicRequest(req)) {
        res.json({
          data: models.map(toAnthropicModel),
          has_more: false,
          first_id: models[0]?.id ?? null,
          last_id: models[models.length - 1]?.id ?? null,
        });
        return;
      }

      res.json({
        object: "list",
        data: models.map(toOpenAIModel),
      });
    } catch (err) {
      sendUpstreamError(req, res, err);
    }
  });

  // Match /models/<id> including slashes like /models/kilo-auto/free
  router.get(/^\/models\/(.+)$/, async (req: Request, res: Response) => {
    const rawId = req.params[0];
    let modelId: string;
    try {
      modelId = decodeURIComponent(rawId);
    } catch {
      sendUpstreamError(req, res, { status: 400, message: "Malformed model identifier" }, 400);
      return;
    }
    const headerProvider =
      typeof req.headers["x-provider"] === "string" ? req.headers["x-provider"] : undefined;

    try {
      let found: CachedModel | undefined;
      if (headerProvider && config.providers[headerProvider.toLowerCase() as ProviderId]) {
        const models = await modelCache.getProviderModels(
          headerProvider.toLowerCase() as ProviderId
        );
        found = models.find((m) => m.id === modelId);
      } else {
        const defaultModels = await modelCache.getProviderModels(config.defaultProvider);
        found = defaultModels.find((m) => m.id === modelId);
        if (!found) {
          const catalog = await modelCache.getCatalog();
          found = catalog.models.find((m) => m.id === modelId || m.fullId === modelId);
        }
      }

      if (!found) {
        sendUpstreamError(req, res, { status: 404, message: `Model '${modelId}' not found` }, 404);
        return;
      }

      res.json(isAnthropicRequest(req) ? toAnthropicModel(found) : toOpenAIModel(found));
    } catch (err) {
      sendUpstreamError(req, res, err);
    }
  });

  return router;
}
