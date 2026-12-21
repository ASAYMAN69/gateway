export type ProviderType = "openai-compatible" | "anthropic";

export type ProviderId =
  | "kilo"
  | "openrouter"
  | "openai"
  | "anthropic"
  | "deepseek"
  | "groq"
  | "mistral"
  | "gemini";

export interface ProviderConfig {
  id: ProviderId;
  name: string;
  type: ProviderType;
  baseURL: string;
  apiKey: string;
  defaultHeaders?: Record<string, string>;
  anonymousFallback?: boolean;
}

export interface GatewayConfig {
  port: number;
  host: string;
  corsOrigin: string;
  gatewayApiKey: string;
  gatewayApiKeys: string[];
  providerFailover: boolean;
  defaultProvider: ProviderId;
  defaultModel: string;
  providers: Record<ProviderId, ProviderConfig>;
}

function resolveProviderBaseURL(
  rawUrl: string | undefined,
  apiKey: string,
  defaultUrl: string,
  useDefaultWhenUnset = false
): string {
  if (rawUrl !== undefined) {
    return rawUrl.trim().replace(/\/+$/, "");
  }
  if (apiKey || useDefaultWhenUnset) {
    return defaultUrl.replace(/\/+$/, "");
  }
  return "";
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): GatewayConfig {
  const defaultProvider = (env.DEFAULT_PROVIDER || "kilo").trim().toLowerCase() as ProviderId;
  const defaultModel = env.DEFAULT_MODEL?.trim() || "kilo-auto/free";

  const kiloKey = env.KILO_API_KEY?.trim() || "";
  const openrouterKey = env.OPENROUTER_API_KEY?.trim() || "";
  const openaiKey = env.OPENAI_API_KEY?.trim() || "";
  const anthropicKey = env.ANTHROPIC_API_KEY?.trim() || "";
  const deepseekKey = env.DEEPSEEK_API_KEY?.trim() || "";
  const groqKey = env.GROQ_API_KEY?.trim() || "";
  const mistralKey = env.MISTRAL_API_KEY?.trim() || "";
  const geminiKey = env.GEMINI_API_KEY?.trim() || "";

  const providers: Record<ProviderId, ProviderConfig> = {
    kilo: {
      id: "kilo",
      name: "Kilo AI (OpenRouter)",
      type: "openai-compatible",
      baseURL: resolveProviderBaseURL(
        env.KILO_BASE_URL,
        kiloKey,
        "https://api.kilo.ai/api/openrouter",
        defaultProvider === "kilo"
      ),
      apiKey: kiloKey,
      defaultHeaders: {
        "HTTP-Referer": "https://kilo.ai/",
        "X-Title": "Kilo Code",
        "User-Agent": "KiloCode/1.0",
      },
      anonymousFallback: env.KILO_ANONYMOUS_FALLBACK !== "false",
    },
    openrouter: {
      id: "openrouter",
      name: "OpenRouter",
      type: "openai-compatible",
      baseURL: resolveProviderBaseURL(
        env.OPENROUTER_BASE_URL,
        openrouterKey,
        "https://openrouter.ai/api/v1",
        defaultProvider === "openrouter"
      ),
      apiKey: openrouterKey,
      defaultHeaders: {
        "HTTP-Referer": "https://localhost/",
        "X-Title": "Unified LLM Gateway",
      },
    },
    openai: {
      id: "openai",
      name: "OpenAI",
      type: "openai-compatible",
      baseURL: resolveProviderBaseURL(
        env.OPENAI_BASE_URL,
        openaiKey,
        "https://api.openai.com/v1",
        defaultProvider === "openai"
      ),
      apiKey: openaiKey,
    },
    anthropic: {
      id: "anthropic",
      name: "Anthropic",
      type: "anthropic",
      baseURL: resolveProviderBaseURL(
        env.ANTHROPIC_BASE_URL,
        anthropicKey,
        "https://api.anthropic.com",
        defaultProvider === "anthropic"
      ),
      apiKey: anthropicKey,
    },
    deepseek: {
      id: "deepseek",
      name: "DeepSeek",
      type: "openai-compatible",
      baseURL: resolveProviderBaseURL(
        env.DEEPSEEK_BASE_URL,
        deepseekKey,
        "https://api.deepseek.com/v1",
        defaultProvider === "deepseek"
      ),
      apiKey: deepseekKey,
    },
    groq: {
      id: "groq",
      name: "Groq",
      type: "openai-compatible",
      baseURL: resolveProviderBaseURL(
        env.GROQ_BASE_URL,
        groqKey,
        "https://api.groq.com/openai/v1",
        defaultProvider === "groq"
      ),
      apiKey: groqKey,
    },
    mistral: {
      id: "mistral",
      name: "Mistral",
      type: "openai-compatible",
      baseURL: resolveProviderBaseURL(
        env.MISTRAL_BASE_URL,
        mistralKey,
        "https://api.mistral.ai/v1",
        defaultProvider === "mistral"
      ),
      apiKey: mistralKey,
    },
    gemini: {
      id: "gemini",
      name: "Google Gemini (OpenAI Compatible)",
      type: "openai-compatible",
      baseURL: resolveProviderBaseURL(
        env.GEMINI_BASE_URL,
        geminiKey,
        "https://generativelanguage.googleapis.com/v1beta/openai",
        defaultProvider === "gemini"
      ),
      apiKey: geminiKey,
    },
  };

  const singleKey = env.GATEWAY_API_KEY?.trim() || "";
  const extraKeys = (env.GATEWAY_API_KEYS || "")
    .split(",")
    .map((k) => k.trim())
    .filter(Boolean);
  const gatewayApiKeys = Array.from(
    new Set([...(singleKey ? [singleKey] : []), ...extraKeys])
  );

  return {
    port: Number(env.PORT || 8787),
    host: env.HOST?.trim() || (env.RENDER ? "0.0.0.0" : "127.0.0.1"),
    corsOrigin: env.CORS_ORIGIN?.trim() || "",
    gatewayApiKey: singleKey,
    gatewayApiKeys,
    providerFailover: env.PROVIDER_FAILOVER === "true",
    defaultProvider: providers[defaultProvider] ? defaultProvider : "kilo",
    defaultModel,
    providers,
  };
}
