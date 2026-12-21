import type { ProviderId } from "./config.js";

export interface CachedModel {
  provider: ProviderId;
  subProvider: string | null;
  id: string;
  name: string;
  fullId: string;
  created: number;
  ownedBy: string;
  contextLength?: number | null;
  maxOutputTokens?: number | null;
  supportedParameters?: string[];
  pricing?: Record<string, string | number> | null;
  isFree?: boolean;
}

export type ProviderValidationStatus =
  | "active"
  | "skipped"
  | "unavailable"
  | "unauthenticated";

export interface ProviderValidationResult {
  id: ProviderId;
  name: string;
  active: boolean;
  status: ProviderValidationStatus;
  authMode: "apiKey" | "anonymous" | "none";
  baseURL: string;
  reason: string;
  checkedAt: string;
}

export interface ProviderCatalogStatus {
  id: ProviderId;
  name: string;
  enabled: boolean;
  validationStatus?: ProviderValidationStatus;
  count: number;
  subProviders: string[];
  lastUpdatedAt: string | null;
  lastError: string | null;
}

export interface UnifiedModelsCatalog {
  updatedAt: string | null;
  refreshIntervalMs: number;
  total: number;
  providers: ProviderCatalogStatus[];
  models: CachedModel[];
}

const GENERIC_OWNED_BY = new Set([
  "system",
  "library",
  "organization-owner",
  "user",
  "openai-internal",
]);

/**
 * Derive a sub-provider name when a gateway/aggregator exposes models from
 * multiple upstream vendors (e.g. "anthropic/claude-opus-5.5" or "openai/gpt-6.3"
 * inside Kilo or OpenRouter). Returns null for direct single-vendor providers.
 */
export function extractSubProvider(
  providerId: ProviderId,
  modelId: string,
  ownedBy?: string
): string | null {
  const slashIdx = modelId.indexOf("/");
  if (slashIdx > 0) {
    const prefix = modelId.slice(0, slashIdx).trim().toLowerCase();
    const isGeminiModelsNamespace = providerId === "gemini" && prefix === "models";
    if (prefix && prefix !== providerId && !isGeminiModelsNamespace) {
      return prefix;
    }
  }

  if (ownedBy) {
    const normalizedOwner = ownedBy.trim().toLowerCase();
    if (
      normalizedOwner &&
      normalizedOwner !== providerId &&
      !GENERIC_OWNED_BY.has(normalizedOwner)
    ) {
      return normalizedOwner;
    }
  }

  return null;
}
