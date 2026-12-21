import express, { type Express } from "express";
import type { GatewayConfig } from "@gateway/shared";
import { createAuthMiddleware } from "./middleware/auth.js";
import { createAnthropicRouter } from "./routes/anthropic.js";
import { createCatalogHandler, createModelsRouter } from "./routes/models.js";
import { createOpenAIRouter } from "./routes/openai.js";
import { ModelCache } from "./services/modelCache.js";

export interface CreateAppOptions {
  modelCache?: ModelCache;
  startModelCache?: boolean;
}

export function createApp(config: GatewayConfig, options?: CreateAppOptions): Express {
  const app = express();
  app.use(express.json({ limit: "25mb" }));

  const modelCache = options?.modelCache ?? new ModelCache(config);
  if (options?.startModelCache !== false) {
    modelCache.start();
  }
  app.locals.modelCache = modelCache;

  // CORS headers for local clients/browsers
  app.use((_req, res, next) => {
    res.setHeader("Access-Control-Allow-Origin", "*");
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
      },
    });
  });

  app.get("/health", (_req, res) => {
    const providers = Object.values(config.providers).map((p) => ({
      id: p.id,
      type: p.type,
      baseURL: p.baseURL,
      configured: Boolean(p.apiKey || p.anonymousFallback),
    }));
    res.json({ status: "ok", defaultProvider: config.defaultProvider, providers });
  });

  const auth = createAuthMiddleware(config);
  const modelsRouter = createModelsRouter(config, modelCache);
  const openaiRouter = createOpenAIRouter(config);
  const anthropicRouter = createAnthropicRouter(config);

  app.get("/models", auth, createCatalogHandler(modelCache));
  app.use("/v1", auth, modelsRouter, openaiRouter, anthropicRouter);
  app.use("/openai/v1", auth, modelsRouter, openaiRouter);
  app.use("/anthropic/v1", auth, modelsRouter, anthropicRouter);

  return app;
}
