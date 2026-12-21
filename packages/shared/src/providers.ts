import Anthropic from "@anthropic-ai/sdk";
import OpenAI from "openai";
import type { GatewayConfig, ProviderConfig, ProviderId } from "./config.js";

export interface ResolvedTarget {
  provider: ProviderConfig;
  model: string;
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
      return { provider: config.providers[candidate], model };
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
        return { provider: providerCfg, model: rest };
      }
    }
  }

  const defaultProvider = config.providers[config.defaultProvider];
  return {
    provider: defaultProvider,
    model: rawModel === "default" ? config.defaultModel : rawModel,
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

/**
 * Execute an OpenAI SDK operation against a provider, falling back to anonymous
 * on Kilo when KILO_ANONYMOUS_FALLBACK is enabled and the configured key is rejected.
 */
export async function withOpenAIProvider<T>(
  provider: ProviderConfig,
  fn: (client: OpenAI) => Promise<T>
): Promise<T> {
  const client = createOpenAIClient(provider);
  try {
    return await fn(client);
  } catch (err) {
    if (provider.id === "kilo" && provider.anonymousFallback && provider.apiKey && isAuthError(err)) {
      const anonClient = createOpenAIClient(provider, "anonymous");
      return await fn(anonClient);
    }
    throw err;
  }
}
