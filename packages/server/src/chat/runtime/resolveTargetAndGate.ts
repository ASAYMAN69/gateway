import type { Request, Response } from "express";
import {
  resolveTarget,
  type GatewayConfig,
  type ProviderId,
  type ProviderValidationResult,
} from "@gateway/shared";
import { ensureProviderActive } from "../../middleware/auth.js";
import type { ModelCache } from "../../services/modelCache.js";
import type { ProviderValidationQueue } from "../../services/providerValidator.js";

export type FailoverCandidate = {
  provider: import("@gateway/shared").ProviderConfig;
  model: string;
};

export async function getFailoverCandidates(
  config: GatewayConfig,
  primaryId: ProviderId,
  requestedModel: string,
  pinned: boolean,
  validationResults?: Map<ProviderId, ProviderValidationResult>,
  modelCache?: ModelCache
): Promise<FailoverCandidate[]> {
  if (!config.providerFailover || pinned) return [];

  const candidates: FailoverCandidate[] = [];
  for (const p of Object.values(config.providers)) {
    if (p.id === primaryId) continue;
    const isActive =
      validationResults && validationResults.size > 0
        ? Boolean(validationResults.get(p.id)?.active)
        : Boolean(p.apiKey || p.anonymousFallback);
    if (!isActive) continue;

    if (modelCache) {
      const models = await modelCache.getProviderModels(p.id);
      const exact = models.find((m) => m.id === requestedModel);
      if (exact) candidates.push({ provider: p, model: exact.id });
    } else if (p.id === "kilo" || p.id === "openrouter") {
      candidates.push({ provider: p, model: requestedModel });
    }
  }
  return candidates;
}

export async function prepareTargetAndGate(
  req: Request,
  res: Response,
  config: GatewayConfig,
  requestedModel: string | undefined,
  headerProvider: string | undefined,
  validationResults?: Map<ProviderId, ProviderValidationResult>,
  validationQueue?: ProviderValidationQueue,
  modelCache?: ModelCache
): Promise<
  | { ok: true; target: ReturnType<typeof resolveTarget>; failover: FailoverCandidate[] }
  | { ok: false }
> {
  const target = resolveTarget(config, requestedModel, headerProvider);
  if (validationQueue?.isPending(target.provider.id)) {
    await validationQueue.waitForProvider(target.provider.id);
  }
  if (!ensureProviderActive(req, res, target.provider.id, validationResults)) return { ok: false };

  const failover = await getFailoverCandidates(
    config,
    target.provider.id,
    target.model,
    target.pinned,
    validationResults,
    modelCache
  );

  return { ok: true, target, failover };
}