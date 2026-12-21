import express, { type Express } from "express";
import type { GatewayConfig, ProviderId, ProviderValidationResult } from "@gateway/shared";
import { createAuthMiddleware, isGatewayAuthorized } from "./middleware/auth.js";
import { createAnthropicRouter } from "./routes/anthropic.js";
import { createCatalogHandler, createModelsRouter } from "./routes/models.js";
import { createOpenAIRouter } from "./routes/openai.js";
import { ModelCache } from "./services/modelCache.js";
import { validateAllProviders, type ProviderCredentialProbe } from "./services/providerValidator.js";
import { UsageTracker } from "./services/usageTracker.js";

export interface CreateAppOptions {
  modelCache?: ModelCache;
  startModelCache?: boolean;
  validationResults?: Map<ProviderId, ProviderValidationResult>;
  usageTracker?: UsageTracker;
  probe?: ProviderCredentialProbe;
}

export function createApp(config: GatewayConfig, options?: CreateAppOptions): Express {
  const app = express();
  app.use(express.json({ limit: "25mb" }));

  // Shared mutable map so /admin/revalidate updates propagate to all routers and ModelCache
  const validationResults =
    options?.validationResults ?? new Map<ProviderId, ProviderValidationResult>();
  const usageTracker = options?.usageTracker ?? new UsageTracker();
  const modelCache =
    options?.modelCache ??
    new ModelCache(config, {
      validationResults: options?.validationResults ? validationResults : undefined,
    });
  if (options?.startModelCache !== false) {
    modelCache.start();
  }
  app.locals.modelCache = modelCache;
  app.locals.validationResults = validationResults;
  app.locals.usageTracker = usageTracker;

  if (config.corsOrigin) {
    app.use((_req, res, next) => {
      res.setHeader("Access-Control-Allow-Origin", config.corsOrigin);
      res.setHeader(
        "Access-Control-Allow-Headers",
        "Content-Type, Authorization, x-api-key, anthropic-version, anthropic-beta, x-provider"
      );
      res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
      next();
    });

    app.options("/{*splat}", (_req, res) => {
      res.sendStatus(204);
    });
  }

  app.get("/", (_req, res) => {
    res.json({
      name: "Unified Anthropic + OpenAI Gateway",
      status: "ok",
      defaultProvider: config.defaultProvider,
      defaultModel: config.defaultModel,
      endpoints: {
        catalog: ["/models", "/v1/models/catalog", "/v1/catalog"],
        openai: ["/v1/chat/completions", "/v1/completions", "/v1/embeddings", "/v1/models"],
        anthropic: ["/v1/messages", "/v1/messages/count_tokens", "/v1/models"],
        ops: ["/health", "/usage", "/v1/usage", "/admin/revalidate"],
      },
    });
  });

  app.get("/health", (req, res) => {
    if (!isGatewayAuthorized(req, config)) {
      res.json({ status: "ok" });
      return;
    }

    const providers = Object.values(config.providers).map((p) => {
      const validation = validationResults.get(p.id);
      return {
        id: p.id,
        type: p.type,
        baseURL: p.baseURL,
        configured: Boolean(p.apiKey || p.anonymousFallback),
        ...(validation
          ? {
              active: validation.active,
              status: validation.status,
              authMode: validation.authMode,
              reason: validation.reason,
              checkedAt: validation.checkedAt,
            }
          : {}),
      };
    });
    res.json({ status: "ok", defaultProvider: config.defaultProvider, providers });
  });

  const auth = createAuthMiddleware(config);
  const modelsRouter = createModelsRouter(config, modelCache);
  const openaiRouter = createOpenAIRouter(config, validationResults, usageTracker, modelCache);
  const anthropicRouter = createAnthropicRouter(
    config,
    validationResults,
    usageTracker,
    modelCache
  );

  app.get("/models", auth, createCatalogHandler(modelCache));
  app.get("/usage", auth, (_req, res) => {
    res.json(usageTracker.getSnapshot());
  });
  app.get("/v1/usage", auth, (_req, res) => {
    res.json(usageTracker.getSnapshot());
  });

  app.post("/admin/revalidate", auth, async (_req, res) => {
    const fresh = await validateAllProviders(config, { probe: options?.probe });
    validationResults.clear();
    for (const [id, result] of fresh.entries()) {
      validationResults.set(id, result);
    }
    modelCache.setValidationResults(validationResults);
    await modelCache.refreshAll({ force: true });
    res.json({
      status: "revalidated",
      providers: Array.from(fresh.values()),
    });
  });

  app.use("/v1", auth, modelsRouter, openaiRouter, anthropicRouter);
  app.use("/openai/v1", auth, modelsRouter, openaiRouter);
  app.use("/anthropic/v1", auth, modelsRouter, anthropicRouter);

  return app;
}
