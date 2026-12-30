import type { Response } from "express";
import type { GatewayConfig, ProviderId, ProviderValidationResult } from "@gateway/shared";
import { ProviderValidationQueue, type ProviderCredentialProbe } from "../services/providerValidator.js";
import type { ModelCache } from "../services/modelCache.js";
import type { UsageTracker } from "../services/usageTracker.js";

export interface RevalidateHandlerDeps {
  config: GatewayConfig;
  validationQueue?: ProviderValidationQueue;
  validationResults: Map<ProviderId, ProviderValidationResult>;
  probe?: ProviderCredentialProbe;
  modelCache: ModelCache;
  usageTracker?: UsageTracker;
}

export async function revalidateProviders(
  _req: unknown,
  res: Response,
  deps: RevalidateHandlerDeps
): Promise<void> {
  const { config, validationQueue, validationResults, probe, modelCache } = deps;

  const queue =
    validationQueue ??
    new ProviderValidationQueue(config, {
      probe,
    });
  await queue.start();
  if (validationResults !== queue.resultsMap) {
    validationResults.clear();
    for (const [id, result] of queue.resultsMap.entries()) {
      validationResults.set(id, result);
    }
  }
  modelCache.setValidationResults(validationResults);
  await modelCache.refreshAll({ force: true });
  res.json({
    status: "revalidated",
    queues: queue.getSnapshot(),
    providers: Array.from(validationResults.values()),
  });
}