import { Router, type Request, type Response } from "express";
import {
  createAnthropicClient,
  withOpenAIProvider,
  type GatewayConfig,
  type ProviderConfig,
  type ProviderId,
} from "@gateway/shared";
import { isAnthropicRequest, sendUpstreamError } from "../middleware/auth.js";

interface NormalizedModel {
  id: string;
  name: string;
  created: number;
  ownedBy: string;
}

async function fetchModelsForProvider(provider: ProviderConfig): Promise<NormalizedModel[]> {
  if (provider.type === "anthropic") {
    if (!provider.apiKey) return [];
    const client = createAnthropicClient(provider);
    const page = await client.models.list();
    return page.data.map((m) => ({
      id: m.id,
      name: m.display_name || m.id,
      created: Math.floor(new Date(m.created_at).getTime() / 1000) || 0,
      ownedBy: provider.id,
    }));
  }

  const page = await withOpenAIProvider(provider, (client) => client.models.list());
  return page.data.map((m) => ({
    id: m.id,
    name: (m as { name?: string }).name || m.id,
    created: m.created || 0,
    ownedBy: m.owned_by || provider.id,
  }));
}

function toOpenAIModel(m: NormalizedModel) {
  return {
    id: m.id,
    object: "model",
    created: m.created,
    owned_by: m.ownedBy,
  };
}

function toAnthropicModel(m: NormalizedModel) {
  return {
    id: m.id,
    type: "model",
    display_name: m.name,
    created_at: m.created ? new Date(m.created * 1000).toISOString() : "1970-01-01T00:00:00.000Z",
  };
}

export function createModelsRouter(config: GatewayConfig): Router {
  const router = Router();

  router.get("/models", async (req: Request, res: Response) => {
    const queryProvider = typeof req.query.provider === "string" ? req.query.provider : undefined;
    const headerProvider =
      typeof req.headers["x-provider"] === "string" ? req.headers["x-provider"] : undefined;
    const requestedProvider = (queryProvider || headerProvider || config.defaultProvider) as ProviderId;
    const provider = config.providers[requestedProvider] ?? config.providers[config.defaultProvider];

    try {
      const models = await fetchModelsForProvider(provider);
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
    const modelId = decodeURIComponent(rawId);
    const headerProvider =
      typeof req.headers["x-provider"] === "string" ? req.headers["x-provider"] : undefined;
    const requestedProvider = (headerProvider || config.defaultProvider) as ProviderId;
    const provider = config.providers[requestedProvider] ?? config.providers[config.defaultProvider];

    try {
      const models = await fetchModelsForProvider(provider);
      const found = models.find((m) => m.id === modelId);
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
