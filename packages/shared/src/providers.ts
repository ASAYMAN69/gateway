import Anthropic from "@anthropic-ai/sdk";
import OpenAI from "openai";
import type { GatewayConfig, ProviderConfig, ProviderId } from "./config.js";
import type { ProviderValidationResult } from "./models.js";

export interface ResolvedTarget {
  provider: ProviderConfig;
  model: string;
  pinned: boolean;
}

const PROVIDER_ALIASES: Record<string, ProviderId> = {
  huggingface: "hf",
  codebuff: "freebuff",
  google: "gemini",
};

function resolveProviderId(raw: string, config: GatewayConfig): ProviderId | null {
  const normalized = raw.trim().toLowerCase();
  const mapped = PROVIDER_ALIASES[normalized] ?? (normalized as ProviderId);
  return mapped in config.providers ? mapped : null;
}

export function resolveTarget(
  config: GatewayConfig,
  requestedModel?: string,
  headerProvider?: string
): ResolvedTarget {
  const rawModel = requestedModel?.trim() || config.defaultModel;

  if (headerProvider) {
    const candidate = resolveProviderId(headerProvider, config);
    if (candidate) {
      const prefix = `${candidate}/`;
      const rawPrefix = `${headerProvider.trim().toLowerCase()}/`;
      const model = rawModel.startsWith(prefix)
        ? rawModel.slice(prefix.length)
        : rawModel.startsWith(rawPrefix)
          ? rawModel.slice(rawPrefix.length)
          : rawModel;
      return { provider: config.providers[candidate], model, pinned: true };
    }
  }

  const slashIdx = rawModel.indexOf("/");
  if (slashIdx > 0) {
    const rawPrefix = rawModel.slice(0, slashIdx).toLowerCase();
    const prefix = resolveProviderId(rawPrefix, config);
    const rest = rawModel.slice(slashIdx + 1);
    if (prefix && rest) {
      const providerCfg = config.providers[prefix];
      const isKiloOpenRouterFree =
        prefix === "openrouter" && rest === "free" && config.defaultProvider === "kilo";
      // Avoid hijacking Kilo model IDs like "openrouter/free"
      if (
        !isKiloOpenRouterFree &&
        (prefix === "kilo" || Boolean(providerCfg.apiKey) || Boolean(providerCfg.anonymousFallback))
      ) {
        return { provider: providerCfg, model: rest, pinned: true };
      }
    }
  }

  const defaultProvider = config.providers[config.defaultProvider];
  return {
    provider: defaultProvider,
    model: rawModel === "default" ? config.defaultModel : rawModel,
    pinned: false,
  };
}

export function resolveRuntimeApiKey(
  provider: ProviderConfig,
  validationResults?: Map<ProviderId, ProviderValidationResult>,
  apiKeyOverride?: string
): string {
  if (apiKeyOverride !== undefined) return apiKeyOverride;
  if (validationResults?.get(provider.id)?.authMode === "anonymous") {
    return "anonymous";
  }
  return provider.apiKey || (provider.anonymousFallback ? "anonymous" : "missing");
}

export function createOpenAIClient(
  provider: ProviderConfig,
  apiKeyOverride?: string,
  validationResults?: Map<ProviderId, ProviderValidationResult>
): OpenAI {
  const apiKey = resolveRuntimeApiKey(provider, validationResults, apiKeyOverride);
  return new OpenAI({
    apiKey,
    baseURL: provider.baseURL,
    defaultHeaders: provider.defaultHeaders,
    maxRetries: 0,
  });
}

export function createAnthropicClient(
  provider: ProviderConfig,
  validationResults?: Map<ProviderId, ProviderValidationResult>
): Anthropic {
  const apiKey =
    validationResults?.get(provider.id)?.authMode === "anonymous"
      ? "anonymous"
      : provider.apiKey || "missing";
  return new Anthropic({
    apiKey,
    baseURL: provider.baseURL,
    defaultHeaders: provider.defaultHeaders,
    maxRetries: 0,
  });
}

export function isAuthError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const anyErr = err as { status?: number; code?: string; error?: { code?: string } };
  return (
    anyErr.status === 401 ||
    anyErr.status === 403 ||
    anyErr.code === "INVALID_TOKEN" ||
    anyErr.error?.code === "INVALID_TOKEN"
  );
}

export function isTransientError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const anyErr = err as { status?: number; code?: string };
  if (
    anyErr.status === 429 ||
    anyErr.status === 502 ||
    anyErr.status === 503 ||
    anyErr.status === 504
  ) {
    return true;
  }
  return (
    anyErr.code === "ECONNRESET" ||
    anyErr.code === "ETIMEDOUT" ||
    anyErr.code === "EAI_AGAIN"
  );
}

function getRetryDelayMs(err: unknown, attempt: number): number {
  const anyErr = err as { headers?: Headers | Record<string, string> };
  const retryAfterRaw =
    anyErr?.headers instanceof Headers
      ? anyErr.headers.get("retry-after")
      : anyErr?.headers?.["retry-after"];
  if (retryAfterRaw) {
    const secs = Number(retryAfterRaw);
    if (Number.isFinite(secs) && secs > 0) {
      return Math.min(secs * 1000, 2000);
    }
  }
  return Math.min(250 * 2 ** attempt, 2000);
}

/**
 * Execute an OpenAI SDK operation against a provider with transient retry
 * (429/502/503/504) and optional anonymous fallback on Kilo.
 */
export async function withOpenAIProvider<T>(
  provider: ProviderConfig,
  fn: (client: OpenAI) => Promise<T>,
  options?: {
    maxRetries?: number;
    validationResults?: Map<ProviderId, ProviderValidationResult>;
    signal?: AbortSignal;
  }
): Promise<T> {
  const maxRetries = options?.maxRetries ?? 2;
  let activeKeyOverride: string | undefined;

  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    if (options?.signal?.aborted) {
      throw new Error("Request aborted by client");
    }
    const client = createOpenAIClient(provider, activeKeyOverride, options?.validationResults);
    try {
      return await fn(client);
    } catch (err) {
      if (
        provider.id === "kilo" &&
        provider.anonymousFallback &&
        provider.apiKey &&
        activeKeyOverride !== "anonymous" &&
        isAuthError(err)
      ) {
        activeKeyOverride = "anonymous";
        continue;
      }

      if (attempt < maxRetries && isTransientError(err) && !options?.signal?.aborted) {
        const delayMs = getRetryDelayMs(err, attempt);
        await new Promise((resolve) => setTimeout(resolve, delayMs));
        continue;
      }
      throw err;
    }
  }

  throw new Error("Exhausted provider retry attempts");
}

/**
 * Execute an Anthropic SDK operation with transient retry (429/502/503/504).
 */
export async function withAnthropicProvider<T>(
  provider: ProviderConfig,
  fn: (client: Anthropic) => Promise<T>,
  options?: {
    maxRetries?: number;
    validationResults?: Map<ProviderId, ProviderValidationResult>;
    signal?: AbortSignal;
  }
): Promise<T> {
  const maxRetries = options?.maxRetries ?? 2;
  const client = createAnthropicClient(provider, options?.validationResults);

  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    if (options?.signal?.aborted) {
      throw new Error("Request aborted by client");
    }
    try {
      return await fn(client);
    } catch (err) {
      if (attempt < maxRetries && isTransientError(err) && !options?.signal?.aborted) {
        const delayMs = getRetryDelayMs(err, attempt);
        await new Promise((resolve) => setTimeout(resolve, delayMs));
        continue;
      }
      throw err;
    }
  }

  throw new Error("Exhausted Anthropic provider retry attempts");
}
