import type {
  GatewayConfig,
  ProviderId,
  ProviderConfig,
  ProviderValidationResult,
} from "@gateway/shared";
import {
  isValidHttpUrl,
} from "../concurrency.js";
import { defaultProbeProviderCredential } from "../probe/httpProbe.js";
import type { ProviderCredentialProbe } from "../probe/outcome.js";
import { ProviderValidationQueue } from "./ProviderValidationQueue.js";

export async function validateProvider(
  provider: ProviderConfig,
  options?: {
    defaultModel?: string;
    probe?: ProviderCredentialProbe;
  }
): Promise<ProviderValidationResult> {
  const checkedAt = new Date().toISOString();
  const probe = options?.probe ?? defaultProbeProviderCredential;
  const defaultModel = options?.defaultModel ?? "kilo-auto/free";

  if (!provider.baseURL || !isValidHttpUrl(provider.baseURL)) {
    return {
      id: provider.id,
      name: provider.name,
      active: false,
      status: "skipped",
      authMode: "none",
      baseURL: provider.baseURL,
      reason: provider.baseURL ? "Invalid endpoint URL" : "Endpoint not provided",
      checkedAt,
    };
  }

  const attempts: Array<{ key: string; mode: "apiKey" | "anonymous" }> = [];
  if (provider.apiKey) {
    attempts.push({ key: provider.apiKey, mode: "apiKey" });
    if (provider.anonymousFallback) {
      attempts.push({ key: "anonymous", mode: "anonymous" });
    }
  } else {
    // Check auth using "anonymous" even when no key is provided
    attempts.push({ key: "anonymous", mode: "anonymous" });
  }

  let lastReason = "Authentication failed";
  let wasReachable = false;

  for (const attempt of attempts) {
    const outcome = await probe(provider, attempt.key, defaultModel);
    if (!outcome.reachable) {
      return {
        id: provider.id,
        name: provider.name,
        active: false,
        status: "unavailable",
        authMode: attempt.mode,
        baseURL: provider.baseURL,
        reason: outcome.reason,
        checkedAt,
      };
    }

    wasReachable = true;
    if (outcome.authenticated) {
      return {
        id: provider.id,
        name: provider.name,
        active: true,
        status: "active",
        authMode: attempt.mode,
        baseURL: provider.baseURL,
        reason: outcome.reason,
        checkedAt,
      };
    }

    lastReason = outcome.reason;
  }

  return {
    id: provider.id,
    name: provider.name,
    active: false,
    status: wasReachable ? "unauthenticated" : "unavailable",
    authMode: provider.apiKey ? "apiKey" : "anonymous",
    baseURL: provider.baseURL,
    reason: lastReason,
    checkedAt,
  };
}

export async function validateAllProviders(
  config: GatewayConfig,
  options?: { probe?: ProviderCredentialProbe; concurrency?: number }
): Promise<Map<ProviderId, ProviderValidationResult>> {
  const queue = new ProviderValidationQueue(config, options);
  await queue.start();
  return queue.resultsMap;
}