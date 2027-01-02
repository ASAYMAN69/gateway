import type { ProviderConfig } from "@gateway/shared";
import { selectProbeModel } from "./modelSelection.js";
import type { ProbeModelEntry } from "./modelSelection.js";
import type { ProbeOutcome } from "./outcome.js";

const DEFAULT_PROBE_TIMEOUT_MS = 8_000;

function networkErrorReason(err: unknown, context: string): ProbeOutcome {
  return {
    reachable: false,
    authenticated: false,
    reason:
      err instanceof Error
        ? err.message
        : `Network error ${context}`,
  };
}

function authRejectionReason(
  status: number,
  context: "anthropic" | "models" | "chat"
): ProbeOutcome {
  const label = context === "chat" ? "Authentication/billing" : "Authentication";
  const suffix =
    context === "models"
      ? " on /models"
      : context === "chat"
        ? " on /chat/completions"
        : "";
  return {
    reachable: true,
    authenticated: false,
    reason: `${label} rejected${suffix} (HTTP ${status})`,
  };
}

const AUTH_REJECTION_HINTS = [
  "invalid_token",
  "invalid_api_key",
  "invalid api key",
  "unauthorized",
  "authentication",
  "missing bearer",
] as const;

/**
 * Default provider probe: an Anthropic `/v1/models` check for Anthropic
 * providers, and a two-step `/models` then empty-`/chat/completions` auth
 * check for OpenAI-compatible providers.
 */
export async function defaultProbeProviderCredential(
  provider: ProviderConfig,
  credential: string,
  defaultModel: string
): Promise<ProbeOutcome> {
  if (provider.id === "deepai") {
    if (!provider.apiKey) {
      return { reachable: false, authenticated: false, reason: "Missing DeepAI API key" };
    }
    return { reachable: true, authenticated: true, reason: "DeepAI key present" };
  }
  if (provider.type === "anthropic") {
    return probeAnthropicModels(provider, credential);
  }
  return probeOpenAICompatible(provider, credential, defaultModel);
}

async function probeAnthropicModels(
  provider: ProviderConfig,
  credential: string
): Promise<ProbeOutcome> {
  const url = `${provider.baseURL}/v1/models`;
  let res: globalThis.Response;
  try {
    res = await fetch(url, {
      method: "GET",
      headers: {
        "x-api-key": credential,
        "anthropic-version": "2023-06-01",
        ...(provider.defaultHeaders ?? {}),
      },
      signal: AbortSignal.timeout(DEFAULT_PROBE_TIMEOUT_MS),
    });
  } catch (err) {
    return networkErrorReason(err, "reaching provider");
  }

  if (res.status >= 500) {
    return {
      reachable: false,
      authenticated: false,
      reason: `Server unavailable (HTTP ${res.status})`,
    };
  }
  if (res.status === 401 || res.status === 403) {
    return authRejectionReason(res.status, "anthropic");
  }
  if (res.ok) {
    return {
      reachable: true,
      authenticated: true,
      reason: "Authenticated via /v1/models",
    };
  }
  return {
    reachable: true,
    authenticated: false,
    reason: `Unexpected status HTTP ${res.status}`,
  };
}

async function probeOpenAICompatible(
  provider: ProviderConfig,
  credential: string,
  defaultModel: string
): Promise<ProbeOutcome> {
  // 1) Check availability via GET /models
  const modelsRes = await fetchModels(provider, credential);
  if (modelsRes !== null && "error" in modelsRes) {
    return networkErrorReason(modelsRes.error, "reaching provider");
  }
  if (modelsRes === null) {
    return {
      reachable: false,
      authenticated: false,
      reason: "Network error reaching provider",
    };
  }
  if (modelsRes.status >= 500) {
    return {
      reachable: false,
      authenticated: false,
      reason: `Server unavailable (HTTP ${modelsRes.status})`,
    };
  }
  if (modelsRes.status === 401 || modelsRes.status === 403) {
    return authRejectionReason(modelsRes.status, "models");
  }
  if (!modelsRes.ok) {
    return {
      reachable: true,
      authenticated: false,
      reason: `Models probe returned HTTP ${modelsRes.status}`,
    };
  }

  let probeModel = provider.id === "kilo" ? defaultModel : "default";
  let modelEntries: ProbeModelEntry[] | undefined;
  try {
    const body = (await modelsRes.json()) as { data?: ProbeModelEntry[] };
    if (Array.isArray(body?.data)) {
      modelEntries = body.data;
      probeModel = selectProbeModel(body.data, provider.id, credential, defaultModel);
    }
  } catch {
    // Non-JSON /models body still leaves server reachable; proceed with fallback model ID
  }

  // Keyless Ollama instances: a non-empty /v1/models list is sufficient.
  // Skip the empty-chat inference probe (slow model loads on third-party hosts).
  if (provider.id === "ollama" || provider.id.startsWith("ollama-")) {
    return modelEntries && modelEntries.length > 0
      ? { reachable: true, authenticated: true, reason: "Authenticated via /models (keyless)" }
      : {
          reachable: true,
          authenticated: false,
          reason: "Ollama /models returned no models",
        };
  }

  // 2) Verify auth on /chat/completions with an empty messages array (0 inference tokens)
  const authRes = await fetchChatCompletions(provider, credential, probeModel);
  if (authRes !== null && "error" in authRes) {
    return networkErrorReason(authRes.error, "checking auth");
  }
  if (authRes === null) {
    return {
      reachable: false,
      authenticated: false,
      reason: "Network error checking auth",
    };
  }

  if (authRes.status >= 500) {
    return {
      reachable: false,
      authenticated: false,
      reason: `Server unavailable on /chat/completions (HTTP ${authRes.status})`,
    };
  }
  if (authRes.status === 401 || authRes.status === 402 || authRes.status === 403) {
    return authRejectionReason(authRes.status, "chat");
  }

  let bodyText = "";
  try {
    bodyText = (await authRes.text()).toLowerCase();
  } catch {
    bodyText = "";
  }

  if (authRes.status === 404 && !bodyText.includes("model_not_found")) {
    return {
      reachable: true,
      authenticated: false,
      reason: "Chat completions endpoint returned HTTP 404",
    };
  }

  if (
    (authRes.status === 400 || authRes.status === 422) &&
    AUTH_REJECTION_HINTS.some((hint) => bodyText.includes(hint))
  ) {
    return {
      reachable: true,
      authenticated: false,
      reason: `Authentication rejected in error body (HTTP ${authRes.status})`,
    };
  }

  if (
    !authRes.ok &&
    authRes.status !== 400 &&
    authRes.status !== 422 &&
    authRes.status !== 404 &&
    authRes.status !== 429
  ) {
    return {
      reachable: true,
      authenticated: false,
      reason: `Unexpected status HTTP ${authRes.status}`,
    };
  }

  return {
    reachable: true,
    authenticated: true,
    reason: "Authenticated",
  };
}

async function fetchModels(
  provider: ProviderConfig,
  credential: string
): Promise<globalThis.Response | { error: unknown } | null> {
  try {
    return await fetch(`${provider.baseURL}/models`, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${credential}`,
        ...(provider.defaultHeaders ?? {}),
      },
      signal: AbortSignal.timeout(DEFAULT_PROBE_TIMEOUT_MS),
    });
  } catch (err) {
    return { error: err };
  }
}

async function fetchChatCompletions(
  provider: ProviderConfig,
  credential: string,
  probeModel: string
): Promise<globalThis.Response | { error: unknown } | null> {
  try {
    return await fetch(`${provider.baseURL}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${credential}`,
        ...(provider.defaultHeaders ?? {}),
      },
      body: JSON.stringify({ model: probeModel, messages: [] }),
      signal: AbortSignal.timeout(DEFAULT_PROBE_TIMEOUT_MS),
    });
  } catch (err) {
    return { error: err };
  }
}