import {
  createAnthropicClient,
  extractSubProvider,
  resolveRuntimeApiKey,
  type CachedModel,
  type GatewayConfig,
  type ProviderCatalogStatus,
  type ProviderConfig,
  type ProviderId,
  type ProviderValidationResult,
  type UnifiedModelsCatalog,
} from "@gateway/shared";

export const DEFAULT_MODEL_REFRESH_INTERVAL_MS = 30_000;

export type ProviderModelsFetcher = (
  provider: ProviderConfig,
  validationResults?: Map<ProviderId, ProviderValidationResult>
) => Promise<CachedModel[]>;

interface ProviderCacheEntry {
  models: CachedModel[];
  lastUpdatedAt: string | null;
  lastError: string | null;
}

export interface ModelCatalogFilter {
  provider?: string;
  subProvider?: string;
  q?: string;
}

interface RawModelItem {
  id?: string;
  name?: string;
  created?: number;
  owned_by?: string;
  context_length?: number;
  context_window?: number;
  max_context_length?: number;
  max_completion_tokens?: number;
  max_tokens?: number;
  supported_parameters?: string[];
  pricing?: Record<string, string | number>;
  isFree?: boolean;
  top_provider?: {
    context_length?: number;
    max_completion_tokens?: number;
  };
}

export async function defaultFetchProviderModels(
  provider: ProviderConfig,
  validationResults?: Map<ProviderId, ProviderValidationResult>
): Promise<CachedModel[]> {
  if (provider.id === "deepai") {
    return [{ provider: provider.id, subProvider: null, id: "standard", name: "standard", fullId: "deepai/standard", created: 0, ownedBy: provider.id, contextLength: null, maxOutputTokens: null }];
  }
  if (provider.type === "anthropic") {
    const client = createAnthropicClient(provider, validationResults);
    const models: CachedModel[] = [];
    for await (const m of client.models.list()) {
      const subProvider = extractSubProvider(provider.id, m.id);
      const raw = m as unknown as { max_tokens?: number; max_input_tokens?: number };
      models.push({
        provider: provider.id,
        subProvider,
        id: m.id,
        name: m.display_name || m.id,
        fullId: `${provider.id}/${m.id}`,
        created: Math.floor(new Date(m.created_at).getTime() / 1000) || 0,
        ownedBy: provider.id,
        contextLength: raw.max_input_tokens ?? null,
        maxOutputTokens: raw.max_tokens ?? null,
      });
    }
    return models;
  }

  const key = resolveRuntimeApiKey(provider, validationResults);
  const headers: Record<string, string> = {
    ...(provider.defaultHeaders ?? {}),
  };
  if (key && key !== "missing") {
    headers.Authorization = `Bearer ${key}`;
  }

  let res = await fetch(`${provider.baseURL}/models`, {
    headers,
    signal: AbortSignal.timeout(10_000),
  });
  if ((res.status === 401 || res.status === 403) && provider.id === "kilo" && provider.anonymousFallback) {
    res = await fetch(`${provider.baseURL}/models`, {
      headers: {
        ...headers,
        Authorization: "Bearer anonymous",
      },
      signal: AbortSignal.timeout(10_000),
    });
  }
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} fetching ${provider.id} models`);
  }

  const payload = (await res.json()) as { data?: RawModelItem[] };
  const items = Array.isArray(payload?.data) ? payload.data : [];

  return items.map((m) => {
    const id = String(m.id ?? "");
    const ownedBy = m.owned_by || provider.id;
    const subProvider = extractSubProvider(provider.id, id, ownedBy);
    const contextLength =
      m.context_length ??
      m.top_provider?.context_length ??
      m.context_window ??
      m.max_context_length ??
      null;
    const maxOutputTokens =
      m.top_provider?.max_completion_tokens ?? m.max_completion_tokens ?? m.max_tokens ?? null;

    return {
      provider: provider.id,
      subProvider,
      id,
      name: m.name || id,
      fullId: `${provider.id}/${id}`,
      created: m.created || 0,
      ownedBy,
      contextLength,
      maxOutputTokens,
      ...(Array.isArray(m.supported_parameters)
        ? { supportedParameters: m.supported_parameters }
        : {}),
      ...(m.pricing ? { pricing: m.pricing } : {}),
      ...(m.isFree !== undefined ? { isFree: Boolean(m.isFree) } : {}),
    };
  });
}

export function isProviderEnabled(provider: ProviderConfig): boolean {
  return Boolean(provider.apiKey || provider.anonymousFallback);
}

/**
 * Polls all enabled providers on a fixed interval (default 30s) and serves
 * cached model lists from server memory without making per-request API calls.
 */
export class ModelCache {
  private readonly config: GatewayConfig;
  private readonly intervalMs: number;
  private readonly fetcher: ProviderModelsFetcher;
  private validationResults?: Map<ProviderId, ProviderValidationResult>;
  private readonly entries = new Map<ProviderId, ProviderCacheEntry>();
  private timer: ReturnType<typeof setInterval> | null = null;
  private inFlight: Promise<void> | null = null;
  private initialized = false;
  private lastCycleAt: string | null = null;

  constructor(
    config: GatewayConfig,
    options?: {
      refreshIntervalMs?: number;
      fetcher?: ProviderModelsFetcher;
      validationResults?: Map<ProviderId, ProviderValidationResult>;
    }
  ) {
    this.config = config;
    this.intervalMs = options?.refreshIntervalMs ?? DEFAULT_MODEL_REFRESH_INTERVAL_MS;
    this.fetcher = options?.fetcher ?? defaultFetchProviderModels;
    this.validationResults = options?.validationResults;

    for (const provider of Object.values(config.providers)) {
      this.entries.set(provider.id, {
        models: [],
        lastUpdatedAt: null,
        lastError: null,
      });
    }
  }

  start(): void {
    if (this.timer) return;
    void this.refreshAll();
    this.timer = setInterval(() => {
      void this.refreshAll();
    }, this.intervalMs);
    this.timer.unref?.();
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  setValidationResults(results: Map<ProviderId, ProviderValidationResult>): void {
    this.validationResults = results;
    for (const [id, result] of results.entries()) {
      if (!result.active) {
        this.entries.set(id, {
          models: [],
          lastUpdatedAt: null,
          lastError: null,
        });
      }
    }
  }

  async ensureInitialized(): Promise<void> {
    if (this.initialized) return;
    await this.refreshAll();
  }

  private isProviderActive(provider: ProviderConfig): boolean {
    if (this.validationResults) {
      return Boolean(this.validationResults.get(provider.id)?.active);
    }
    return isProviderEnabled(provider);
  }

  async refreshAll(options?: { force?: boolean }): Promise<void> {
    if (this.inFlight) {
      if (options?.force) {
        await this.inFlight;
      } else {
        return this.inFlight;
      }
    }

    this.inFlight = (async () => {
      const enabledProviders = Object.values(this.config.providers).filter((p) =>
        this.isProviderActive(p)
      );

      await Promise.allSettled(
        enabledProviders.map(async (provider) => {
          const existing = this.entries.get(provider.id) ?? {
            models: [],
            lastUpdatedAt: null,
            lastError: null,
          };
          try {
            const models = await this.fetcher(provider, this.validationResults);
            this.entries.set(provider.id, {
              models,
              lastUpdatedAt: new Date().toISOString(),
              lastError: null,
            });
          } catch (err) {
            const message = err instanceof Error ? err.message : String(err);
            // Preserve previously cached models if a background refresh fails
            this.entries.set(provider.id, {
              models: existing.models,
              lastUpdatedAt: existing.lastUpdatedAt,
              lastError: message,
            });
          }
        })
      );

      this.lastCycleAt = new Date().toISOString();
      this.initialized = true;
    })();

    try {
      await this.inFlight;
    } finally {
      this.inFlight = null;
    }
  }

  async getProviderModels(providerId: ProviderId): Promise<CachedModel[]> {
    await this.ensureInitialized();
    return this.entries.get(providerId)?.models ?? [];
  }

  async getCatalog(filter?: ModelCatalogFilter): Promise<UnifiedModelsCatalog> {
    await this.ensureInitialized();

    const providerFilter = filter?.provider?.trim().toLowerCase();
    const subProviderFilter = filter?.subProvider?.trim().toLowerCase();
    const queryFilter = filter?.q?.trim().toLowerCase();

    const providers: ProviderCatalogStatus[] = [];
    const allModels: CachedModel[] = [];

    for (const provider of Object.values(this.config.providers)) {
      const entry = this.entries.get(provider.id);
      const models = entry?.models ?? [];
      const subProviders = Array.from(
        new Set(models.map((m) => m.subProvider).filter((s): s is string => Boolean(s)))
      ).sort();

      const validation = this.validationResults?.get(provider.id);
      providers.push({
        id: provider.id,
        name: provider.name,
        enabled: this.isProviderActive(provider),
        ...(validation ? { validationStatus: validation.status } : {}),
        count: models.length,
        subProviders,
        lastUpdatedAt: entry?.lastUpdatedAt ?? null,
        lastError: entry?.lastError ?? null,
      });

      for (const m of models) {
        if (providerFilter && providerFilter !== "all" && m.provider !== providerFilter) continue;
        if (subProviderFilter && (m.subProvider ?? "").toLowerCase() !== subProviderFilter) {
          continue;
        }
        if (queryFilter) {
          const haystack = `${m.provider} ${m.subProvider ?? ""} ${m.id} ${m.name}`.toLowerCase();
          if (!haystack.includes(queryFilter)) continue;
        }
        allModels.push(m);
      }
    }

    return {
      updatedAt: this.lastCycleAt,
      refreshIntervalMs: this.intervalMs,
      total: allModels.length,
      providers,
      models: allModels,
    };
  }
}
