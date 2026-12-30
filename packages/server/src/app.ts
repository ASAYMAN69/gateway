import express, { type Express, type Request, type Response } from "express";
import type { GatewayConfig, ProviderId, ProviderValidationResult } from "@gateway/shared";
import {
  buildAuthKeyStore,
  createAuthMiddleware,
  type AuthKeyStore,
} from "./middleware/auth.js";
import { createAnthropicRouter } from "./routes/anthropic.js";
import { createCatalogHandler, createModelsRouter } from "./routes/models.js";
import { createOpenAIRouter } from "./routes/openai.js";
import { ModelCache } from "./services/modelCache.js";
import {
  ProviderValidationQueue,
  type ProviderCredentialProbe,
} from "./services/providerValidator.js";
import { UsageTracker } from "./services/usageTracker.js";
import { healthHandler, type HealthHandlerOptions } from "./health/healthHandler.js";
import { revalidateProviders, type RevalidateHandlerDeps } from "./admin/revalidate.js";

export interface CreateAppOptions {
  modelCache?: ModelCache;
  startModelCache?: boolean;
  validationResults?: Map<ProviderId, ProviderValidationResult>;
  validationQueue?: ProviderValidationQueue;
  authKeyStore?: AuthKeyStore;
  usageTracker?: UsageTracker;
  probe?: ProviderCredentialProbe;
}

export function createApp(config: GatewayConfig, options?: CreateAppOptions): Express {
  const app = express();
  app.use(express.json({ limit: "25mb" }));

  const startedAtMs = Date.now();
  const validationQueue = options?.validationQueue;
  // Shared mutable map so background queue & /admin/revalidate updates propagate everywhere
  const validationResults =
    options?.validationResults ??
    validationQueue?.resultsMap ??
    new Map<ProviderId, ProviderValidationResult>();
  const authKeyStore = options?.authKeyStore ?? buildAuthKeyStore(config);
  const usageTracker = options?.usageTracker ?? new UsageTracker();
  const hasValidationSource = Boolean(options?.validationResults || validationQueue);
  const modelCache =
    options?.modelCache ??
    new ModelCache(config, {
      validationResults: hasValidationSource ? validationResults : undefined,
    });
  if (options?.startModelCache !== false) {
    modelCache.start();
  }
  app.locals.modelCache = modelCache;
  app.locals.validationResults = validationResults;
  app.locals.validationQueue = validationQueue;
  app.locals.authKeyStore = authKeyStore;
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

  const healthOptions: HealthHandlerOptions = {
    config,
    startedAtMs,
    validationQueue,
    validationResults,
    authKeyStore,
  };

  // Unauthenticated liveness & health-check endpoints for PaaS / load balancers
  app.get("/health", (req: Request, res: Response) => healthHandler(req, res, healthOptions));
  app.get("/healthz", (req: Request, res: Response) => healthHandler(req, res, healthOptions));

  // Enforce pre-loaded in-memory .env API key across every other endpoint & unknown path
  const auth = createAuthMiddleware(authKeyStore);
  app.use(auth);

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
        ops: ["/health", "/healthz", "/usage", "/v1/usage", "/admin/revalidate"],
      },
    });
  });

  const modelsRouter = createModelsRouter(config, modelCache);
  const openaiRouter = createOpenAIRouter(
    config,
    validationResults,
    usageTracker,
    modelCache,
    validationQueue
  );
  const anthropicRouter = createAnthropicRouter(
    config,
    validationResults,
    usageTracker,
    modelCache,
    validationQueue
  );

  app.get("/models", createCatalogHandler(modelCache));
  app.get("/usage", (_req, res) => {
    res.json(usageTracker.getSnapshot());
  });
  app.get("/v1/usage", (_req, res) => {
    res.json(usageTracker.getSnapshot());
  });

  const revalidateDeps: RevalidateHandlerDeps = {
    config,
    validationQueue,
    validationResults,
    probe: options?.probe,
    modelCache,
    usageTracker,
  };

  app.post("/admin/revalidate", (_req, res) =>
    revalidateProviders(_req, res, revalidateDeps)
  );

  app.use("/v1", modelsRouter, openaiRouter, anthropicRouter);
  app.use("/openai/v1", modelsRouter, openaiRouter);
  app.use("/anthropic/v1", modelsRouter, anthropicRouter);

  return app;
}
