import type {
  GatewayConfig,
  ProviderConfig,
  ProviderId,
  ProviderValidationResult,
} from "@gateway/shared";

const DEFAULT_PROBE_TIMEOUT_MS = 8_000;

export interface ProbeOutcome {
  reachable: boolean;
  authenticated: boolean;
  reason: string;
}

export type ProviderCredentialProbe = (
  provider: ProviderConfig,
  credential: string,
  defaultModel: string
) => Promise<ProbeOutcome>;

export function isValidHttpUrl(rawUrl: string): boolean {
  if (!rawUrl) return false;
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

export interface ProbeModelEntry {
  id?: string;
  isFree?: boolean;
}

export function selectProbeModel(
  models: ProbeModelEntry[],
  providerId: ProviderId,
  credential: string,
  defaultModel: string
): string {
  const fallback = providerId === "kilo" ? defaultModel : "default";
  if (credential === "anonymous") {
    const freeModel = models.find(
      (m) =>
        m.isFree === true ||
        m.id === defaultModel ||
        Boolean(m.id && (m.id.endsWith(":free") || m.id.endsWith("-free")))
    );
    if (freeModel?.id) return freeModel.id;
    return fallback;
  }

  const exactDefault = models.find((m) => m.id === defaultModel)?.id;
  return exactDefault || models[0]?.id || fallback;
}

export async function defaultProbeProviderCredential(
  provider: ProviderConfig,
  credential: string,
  defaultModel: string
): Promise<ProbeOutcome> {
  const timeoutSignal = AbortSignal.timeout(DEFAULT_PROBE_TIMEOUT_MS);

  if (provider.type === "anthropic") {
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
        signal: timeoutSignal,
      });
    } catch (err) {
      return {
        reachable: false,
        authenticated: false,
        reason: err instanceof Error ? err.message : "Network error reaching provider",
      };
    }

    if (res.status >= 500) {
      return {
        reachable: false,
        authenticated: false,
        reason: `Server unavailable (HTTP ${res.status})`,
      };
    }
    if (res.status === 401 || res.status === 403) {
      return {
        reachable: true,
        authenticated: false,
        reason: `Authentication rejected (HTTP ${res.status})`,
      };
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

  // OpenAI-compatible provider:
  // 1) Check availability via GET /models
  let modelsRes: globalThis.Response;
  try {
    modelsRes = await fetch(`${provider.baseURL}/models`, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${credential}`,
        ...(provider.defaultHeaders ?? {}),
      },
      signal: timeoutSignal,
    });
  } catch (err) {
    return {
      reachable: false,
      authenticated: false,
      reason: err instanceof Error ? err.message : "Network error reaching provider",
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
    return {
      reachable: true,
      authenticated: false,
      reason: `Authentication rejected on /models (HTTP ${modelsRes.status})`,
    };
  }
  if (!modelsRes.ok) {
    return {
      reachable: true,
      authenticated: false,
      reason: `Models probe returned HTTP ${modelsRes.status}`,
    };
  }

  let probeModel = provider.id === "kilo" ? defaultModel : "default";
  try {
    const body = (await modelsRes.json()) as { data?: ProbeModelEntry[] };
    if (Array.isArray(body?.data)) {
      probeModel = selectProbeModel(body.data, provider.id, credential, defaultModel);
    }
  } catch {
    // Non-JSON /models body still leaves server reachable; proceed with fallback model ID
  }

  // 2) Verify auth on /chat/completions with an empty messages array (0 inference tokens)
  let authRes: globalThis.Response;
  try {
    authRes = await fetch(`${provider.baseURL}/chat/completions`, {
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
    return {
      reachable: false,
      authenticated: false,
      reason: err instanceof Error ? err.message : "Network error checking auth",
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
    return {
      reachable: true,
      authenticated: false,
      reason: `Authentication/billing rejected on /chat/completions (HTTP ${authRes.status})`,
    };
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

  const authRejectionHints = [
    "invalid_token",
    "invalid_api_key",
    "invalid api key",
    "unauthorized",
    "authentication",
    "missing bearer",
  ];
  if (
    (authRes.status === 400 || authRes.status === 422) &&
    authRejectionHints.some((hint) => bodyText.includes(hint))
  ) {
    return {
      reachable: true,
      authenticated: false,
      reason: `Authentication rejected in error body (HTTP ${authRes.status})`,
    };
  }

  if (!authRes.ok && authRes.status !== 400 && authRes.status !== 422 && authRes.status !== 404 && authRes.status !== 429) {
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
  options?: { probe?: ProviderCredentialProbe }
): Promise<Map<ProviderId, ProviderValidationResult>> {
  const results = new Map<ProviderId, ProviderValidationResult>();
  const providers = Object.values(config.providers);

  const settled = await Promise.all(
    providers.map((provider) =>
      validateProvider(provider, {
        defaultModel: config.defaultModel,
        probe: options?.probe,
      })
    )
  );

  for (const result of settled) {
    results.set(result.id, result);
  }

  return results;
}
