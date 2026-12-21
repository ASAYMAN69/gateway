import Anthropic from "@anthropic-ai/sdk";
import OpenAI from "openai";
import type { GatewayConfig, ProviderConfig, ProviderId } from "./config.js";

export interface ResolvedTarget {
  provider: ProviderConfig;
  model: string;
  pinned: boolean;
}

const KNOWN_PROVIDERS = new Set<ProviderId>([
  "kilo",
  "openrouter",
  "openai",
  "anthropic",
  "deepseek",
  "groq",
  "mistral",
  "gemini",
]);

export function resolveTarget(
  config: GatewayConfig,
  requestedModel?: string,
  headerProvider?: string
): ResolvedTarget {
  const rawModel = requestedModel?.trim() || config.defaultModel;

  if (headerProvider) {
    const candidate = headerProvider.trim().toLowerCase() as ProviderId;
    if (KNOWN_PROVIDERS.has(candidate)) {
      const prefix = `${candidate}/`;
      const model = rawModel.startsWith(prefix) ? rawModel.slice(prefix.length) : rawModel;
      return { provider: config.providers[candidate], model, pinned: true };
    }
  }

  const slashIdx = rawModel.indexOf("/");
  if (slashIdx > 0) {
    const prefix = rawModel.slice(0, slashIdx).toLowerCase() as ProviderId;
    const rest = rawModel.slice(slashIdx + 1);
    if (KNOWN_PROVIDERS.has(prefix) && rest) {
      const providerCfg = config.providers[prefix];
      // Avoid hijacking Kilo model IDs like "openrouter/free" if OpenRouter isn't configured
      if (prefix === "kilo" || Boolean(providerCfg.apiKey)) {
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

export function createOpenAIClient(provider: ProviderConfig, apiKeyOverride?: string): OpenAI {
  const apiKey =
    apiKeyOverride ?? (provider.apiKey || (provider.anonymousFallback ? "anonymous" : "missing"));
  return new OpenAI({
    apiKey,
    baseURL: provider.baseURL,
    defaultHeaders: provider.defaultHeaders,
  });
}

export function createAnthropicClient(provider: ProviderConfig): Anthropic {
  return new Anthropic({
    apiKey: provider.apiKey || "missing",
    baseURL: provider.baseURL,
    defaultHeaders: provider.defaultHeaders,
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
  options?: { maxRetries?: number }
): Promise<T> {
  const maxRetries = options?.maxRetries ?? 2;
  let activeKeyOverride: string | undefined;

  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    const client = createOpenAIClient(provider, activeKeyOverride);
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
        return await fn(createOpenAIClient(provider, "anonymous"));
      }

      if (attempt < maxRetries && isTransientError(err)) {
        const delayMs = getRetryDelayMs(err, attempt);
        await new Promise((resolve) => setTimeout(resolve, delayMs));
        continue;
      }
      throw err;
    }
  }

  throw new Error("Exhausted provider retry attempts");
}
