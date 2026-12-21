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
  gatewayApiKey: string;
  defaultProvider: ProviderId;
  defaultModel: string;
  providers: Record<ProviderId, ProviderConfig>;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): GatewayConfig {
  const defaultProvider = (env.DEFAULT_PROVIDER || "kilo") as ProviderId;
  const defaultModel = env.DEFAULT_MODEL || "kilo-auto/free";

  const providers: Record<ProviderId, ProviderConfig> = {
    kilo: {
      id: "kilo",
      name: "Kilo AI (OpenRouter)",
      type: "openai-compatible",
      baseURL: (env.KILO_BASE_URL || "https://api.kilo.ai/api/openrouter").replace(/\/+$/, ""),
      apiKey: env.KILO_API_KEY || "",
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
      baseURL: (env.OPENROUTER_BASE_URL || "https://openrouter.ai/api/v1").replace(/\/+$/, ""),
      apiKey: env.OPENROUTER_API_KEY || "",
      defaultHeaders: {
        "HTTP-Referer": "https://localhost/",
        "X-Title": "Unified LLM Gateway",
      },
    },
    openai: {
      id: "openai",
      name: "OpenAI",
      type: "openai-compatible",
      baseURL: (env.OPENAI_BASE_URL || "https://api.openai.com/v1").replace(/\/+$/, ""),
      apiKey: env.OPENAI_API_KEY || "",
    },
    anthropic: {
      id: "anthropic",
      name: "Anthropic",
      type: "anthropic",
      baseURL: (env.ANTHROPIC_BASE_URL || "https://api.anthropic.com").replace(/\/+$/, ""),
      apiKey: env.ANTHROPIC_API_KEY || "",
    },
    deepseek: {
      id: "deepseek",
      name: "DeepSeek",
      type: "openai-compatible",
      baseURL: (env.DEEPSEEK_BASE_URL || "https://api.deepseek.com/v1").replace(/\/+$/, ""),
      apiKey: env.DEEPSEEK_API_KEY || "",
    },
    groq: {
      id: "groq",
      name: "Groq",
      type: "openai-compatible",
      baseURL: (env.GROQ_BASE_URL || "https://api.groq.com/openai/v1").replace(/\/+$/, ""),
      apiKey: env.GROQ_API_KEY || "",
    },
    mistral: {
      id: "mistral",
      name: "Mistral",
      type: "openai-compatible",
      baseURL: (env.MISTRAL_BASE_URL || "https://api.mistral.ai/v1").replace(/\/+$/, ""),
      apiKey: env.MISTRAL_API_KEY || "",
    },
    gemini: {
      id: "gemini",
      name: "Google Gemini (OpenAI Compatible)",
      type: "openai-compatible",
      baseURL: (
        env.GEMINI_BASE_URL || "https://generativelanguage.googleapis.com/v1beta/openai"
      ).replace(/\/+$/, ""),
      apiKey: env.GEMINI_API_KEY || "",
    },
  };

  return {
    port: Number(env.PORT || 8787),
    host: env.HOST || "127.0.0.1",
    gatewayApiKey: env.GATEWAY_API_KEY || "",
    defaultProvider: providers[defaultProvider] ? defaultProvider : "kilo",
    defaultModel,
    providers,
  };
}
