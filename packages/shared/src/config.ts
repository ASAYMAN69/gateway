import { OPENCODE_CATALOG_PROVIDERS } from "./opencodeProviders.js";

export type ProviderType = "openai-compatible" | "anthropic";

export type CoreProviderId =
  | "kilo"
  | "openrouter"
  | "openai"
  | "anthropic"
  | "deepseek"
  | "groq"
  | "mistral"
  | "gemini"
  | "opencode"
  | "agentrouter"
  | "cline"
  | "zoocode"
  | "hf"
  | "freebuff"
  | "deepai"
  | "ollama";

export type ProviderId = CoreProviderId | (string & {});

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

interface ProviderSpec {
  id: ProviderId;
  name: string;
  type: ProviderType;
  urlEnvKeys: string[];
  keyEnvKeys: string[];
  defaultUrl: string;
  defaultHeaders?: Record<string, string>;
  anonymousFallbackEnv?: string;
}

const PROVIDER_SPECS: ProviderSpec[] = [
  {
    id: "kilo",
    name: "Kilo AI (OpenRouter)",
    type: "openai-compatible",
    urlEnvKeys: ["KILO_BASE_URL", "KILO_API_URL"],
    keyEnvKeys: ["KILO_API_KEY"],
    defaultUrl: "https://api.kilo.ai/api/openrouter",
    defaultHeaders: {
      "HTTP-Referer": "https://kilo.ai/",
      "X-Title": "Kilo Code",
      "User-Agent": "KiloCode/1.0",
    },
    anonymousFallbackEnv: "KILO_ANONYMOUS_FALLBACK",
  },
  {
    id: "openrouter",
    name: "OpenRouter",
    type: "openai-compatible",
    urlEnvKeys: ["OPENROUTER_BASE_URL", "OPENROUTER_API_URL"],
    keyEnvKeys: ["OPENROUTER_API_KEY"],
    defaultUrl: "https://openrouter.ai/api/v1",
    defaultHeaders: {
      "HTTP-Referer": "https://localhost/",
      "X-Title": "Unified LLM Gateway",
    },
  },
  {
    id: "openai",
    name: "OpenAI",
    type: "openai-compatible",
    urlEnvKeys: ["OPENAI_BASE_URL", "OPENAI_API_URL"],
    keyEnvKeys: ["OPENAI_API_KEY"],
    defaultUrl: "https://api.openai.com/v1",
  },
  {
    id: "anthropic",
    name: "Anthropic",
    type: "anthropic",
    urlEnvKeys: ["ANTHROPIC_BASE_URL", "ANTHROPIC_API_URL"],
    keyEnvKeys: ["ANTHROPIC_API_KEY"],
    defaultUrl: "https://api.anthropic.com",
  },
  {
    id: "deepseek",
    name: "DeepSeek",
    type: "openai-compatible",
    urlEnvKeys: ["DEEPSEEK_BASE_URL", "DEEPSEEK_API_URL"],
    keyEnvKeys: ["DEEPSEEK_API_KEY"],
    defaultUrl: "https://api.deepseek.com/v1",
  },
  {
    id: "groq",
    name: "Groq",
    type: "openai-compatible",
    urlEnvKeys: ["GROQ_BASE_URL", "GROQ_API_URL"],
    keyEnvKeys: ["GROQ_API_KEY"],
    defaultUrl: "https://api.groq.com/openai/v1",
  },
  {
    id: "mistral",
    name: "Mistral",
    type: "openai-compatible",
    urlEnvKeys: ["MISTRAL_BASE_URL", "MISTRAL_API_URL"],
    keyEnvKeys: ["MISTRAL_API_KEY"],
    defaultUrl: "https://api.mistral.ai/v1",
  },
  {
    id: "gemini",
    name: "Google Gemini (OpenAI Compatible)",
    type: "openai-compatible",
    urlEnvKeys: ["GEMINI_BASE_URL", "GEMINI_API_URL"],
    keyEnvKeys: ["GEMINI_API_KEY", "GOOGLE_API_KEY", "GOOGLE_AI_API_KEY"],
    defaultUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
  },
  {
    id: "opencode",
    name: "OpenCode Zen",
    type: "openai-compatible",
    urlEnvKeys: ["OPENCODE_BASE_URL", "OPENCODE_API_URL"],
    keyEnvKeys: ["OPENCODE_API_KEY"],
    defaultUrl: "https://opencode.ai/zen/v1",
    defaultHeaders: {
      "HTTP-Referer": "https://opencode.ai/",
      "User-Agent": "opencode/latest/1.18.25/cli",
      "x-opencode-client": "tui",
      "x-opencode-session": "gateway",
    },
  },
  {
    id: "agentrouter",
    name: "AgentRouter",
    type: "openai-compatible",
    urlEnvKeys: ["AGENTROUTER_BASE_URL", "AGENTROUTER_API_URL"],
    keyEnvKeys: ["AGENTROUTER_API_KEY"],
    defaultUrl: "https://agentrouter.org/v1",
    defaultHeaders: {
      "HTTP-Referer": "https://agentrouter.org/",
      "X-Title": "Unified LLM Gateway",
      "User-Agent": "Cline/3.0.0",
    },
  },
  {
    id: "cline",
    name: "Cline API",
    type: "openai-compatible",
    urlEnvKeys: ["CLINE_BASE_URL", "CLINE_API_URL"],
    keyEnvKeys: ["CLINE_API_KEY"],
    defaultUrl: "https://api.cline.bot/api/v1",
    defaultHeaders: {
      "HTTP-Referer": "https://cline.bot/",
      "X-Title": "Unified LLM Gateway",
    },
  },
  {
    id: "zoocode",
    name: "Zoo Code",
    type: "openai-compatible",
    urlEnvKeys: ["ZOOCODE_BASE_URL", "ZOOCODE_API_URL"],
    keyEnvKeys: ["ZOOCODE_API_KEY"],
    defaultUrl: "https://www.zoocode.dev/api/gateway/v1",
    defaultHeaders: {
      "HTTP-Referer": "https://zoocode.dev/",
      "X-Title": "Unified LLM Gateway",
      "X-Zoo-Editor": "vscode",
      "X-Zoo-Extension-Version": "3.0.0",
    },
  },
  {
    id: "hf",
    name: "Hugging Face Inference",
    type: "openai-compatible",
    urlEnvKeys: ["HF_BASE_URL", "HF_API_URL"],
    keyEnvKeys: ["HF_API_KEY", "HF_TOKEN"],
    defaultUrl: "https://router.huggingface.co/v1",
  },
  {
    id: "freebuff",
    name: "Freebuff / Codebuff",
    type: "openai-compatible",
    urlEnvKeys: ["FREEBUFF_BASE_URL", "FREEBUFF_API_URL"],
    keyEnvKeys: ["FREEBUFF_API_KEY", "CODEBUFF_API_KEY"],
    defaultUrl: "https://www.codebuff.com/api/v1",
    defaultHeaders: {
      "HTTP-Referer": "https://freebuff.com/",
      "X-Title": "Unified LLM Gateway",
      "User-Agent": "Freebuff/1.0.0",
    },
  },
  {
    id: "deepai",
    name: "DeepAI",
    type: "openai-compatible",
    urlEnvKeys: ["DEEPAI_BASE_URL", "DEEPAI_API_URL"],
    keyEnvKeys: ["DEEPAI_API_KEY"],
    defaultUrl: "https://api.deepai.org",
  },
];

function firstEnvValue(env: NodeJS.ProcessEnv, keys: string[]): string | undefined {
  for (const k of keys) {
    if (env[k] !== undefined) return env[k];
  }
  return undefined;
}

function toEnvPrefix(id: string): string {
  return id.toUpperCase().replace(/[^A-Z0-9]+/g, "_");
}

function getAllProviderSpecs(): ProviderSpec[] {
  const catalogSpecs: ProviderSpec[] = OPENCODE_CATALOG_PROVIDERS.map((entry) => {
    const prefix = toEnvPrefix(entry.id);
    const defaultKeyVar = `${prefix}_API_KEY`;
    const keyEnvKeys = entry.keyEnvKeys.includes(defaultKeyVar)
      ? entry.keyEnvKeys
      : [...entry.keyEnvKeys, defaultKeyVar];
    return {
      id: entry.id,
      name: entry.name,
      type: entry.type,
      urlEnvKeys: [`${prefix}_BASE_URL`, `${prefix}_API_URL`],
      keyEnvKeys,
      defaultUrl: entry.defaultUrl,
    };
  });
  return [...PROVIDER_SPECS, ...catalogSpecs];
}

function normalizeBaseUrl(raw: string, providerId: ProviderId, type: ProviderType): string {
  let clean = raw.trim().replace(/\/+$/, "");
  clean = clean.replace(/\/chat\/completions$/, "");
  if (type === "anthropic") {
    clean = clean.replace(/\/v1\/messages$/, "").replace(/\/v1$/, "");
  }
  if (
    (providerId === "agentrouter" || providerId === "ollama" || providerId.startsWith("ollama-")) &&
    clean &&
    !clean.endsWith("/v1")
  ) {
    try {
      const parsed = new URL(clean);
      if (parsed.pathname === "" || parsed.pathname === "/") {
        clean = `${clean}/v1`;
      }
    } catch {
      // Keep invalid URL untouched so startup validation rejects it cleanly
    }
  }
  return clean;
}

function resolveProviderBaseURL(
  rawUrl: string | undefined,
  apiKey: string,
  defaultUrl: string,
  providerId: ProviderId,
  type: ProviderType,
  useDefaultWhenUnset = false
): string {
  if (rawUrl !== undefined) {
    return normalizeBaseUrl(rawUrl, providerId, type);
  }
  if (apiKey || useDefaultWhenUnset) {
    return defaultUrl.replace(/\/+$/, "");
  }
  return "";
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): GatewayConfig {
  const defaultProvider = (env.DEFAULT_PROVIDER || "kilo").trim().toLowerCase() as ProviderId;
  const defaultModel = env.DEFAULT_MODEL?.trim() || "kilo-auto/free";

  const providers = {} as Record<ProviderId, ProviderConfig>;
  for (const spec of getAllProviderSpecs()) {
    const rawKey = firstEnvValue(env, spec.keyEnvKeys)?.trim() || "";
    const rawUrl = firstEnvValue(env, spec.urlEnvKeys);
    providers[spec.id] = {
      id: spec.id,
      name: spec.name,
      type: spec.type,
      baseURL: resolveProviderBaseURL(
        rawUrl,
        rawKey,
        spec.defaultUrl,
        spec.id,
        spec.type,
        defaultProvider === spec.id
      ),
      apiKey: rawKey,
      ...(spec.defaultHeaders ? { defaultHeaders: spec.defaultHeaders } : {}),
      ...(spec.anonymousFallbackEnv
        ? { anonymousFallback: env[spec.anonymousFallbackEnv] !== "false" }
        : {}),
    };
  }

  // Env-driven Ollama instances: comma-separated OLLAMA_BASE_URLS creates one
  // keyless openai-compatible provider per URL (ollama, ollama-2, ...).
  // Unset/empty creates none, leaving behavior identical to before.
  const ollamaUrls = Array.from(
    new Set(
      (env.OLLAMA_BASE_URLS || "")
        .split(",")
        .map((u) => u.trim())
        .filter(Boolean)
    )
  );
  const ollamaApiKey = env.OLLAMA_API_KEY?.trim() || "";
  ollamaUrls.forEach((rawUrl, index) => {
    const id = index === 0 ? "ollama" : `ollama-${index + 1}`;
    providers[id] = {
      id,
      name: index === 0 ? "Ollama" : `Ollama ${index + 1}`,
      type: "openai-compatible",
      baseURL: normalizeBaseUrl(rawUrl, id, "openai-compatible"),
      apiKey: ollamaApiKey,
      anonymousFallback: true,
    };
  });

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
