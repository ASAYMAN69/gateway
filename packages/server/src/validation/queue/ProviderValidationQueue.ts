import type {
  GatewayConfig,
  ProviderConfig,
  ProviderId,
  ProviderValidationResult,
} from "@gateway/shared";
import {
  isValidHttpUrl,
  computeConcurrencyLimit,
} from "../concurrency.js";
import { validateProvider } from "./core.js";
import { defaultProbeProviderCredential } from "../probe/httpProbe.js";
import type { ProviderCredentialProbe } from "../probe/outcome.js";

export interface ValidationQueueSnapshot {
  running: boolean;
  concurrency: number;
  total: number;
  verifiedCount: number;
  staleCount: number;
  pendingCount: number;
  verified: ProviderValidationResult[];
  stale: ProviderValidationResult[];
}

/**
 * Sliding-window validation pool backed by in-memory verified & stale queues.
 * As soon as any worker completes, it moves the provider to verifiedQueue or
 * staleQueue and immediately pulls the next pending provider without waiting
 * for slower probes.
 */
export class ProviderValidationQueue {
  readonly resultsMap = new Map<ProviderId, ProviderValidationResult>();
  readonly verifiedQueue: ProviderValidationResult[] = [];
  readonly staleQueue: ProviderValidationResult[] = [];

  private readonly config: GatewayConfig;
  private readonly probe: ProviderCredentialProbe;
  private readonly concurrency: number;
  private readonly pendingIds = new Set<ProviderId>();
  private readonly waiters = new Map<ProviderId, Array<() => void>>();
  private activeRun: Promise<void> | null = null;
  private running = false;

  constructor(
    config: GatewayConfig,
    options?: {
      probe?: ProviderCredentialProbe;
      concurrency?: number;
    }
  ) {
    this.config = config;
    this.probe = options?.probe ?? defaultProbeProviderCredential;
    const envConcurrency = process.env.VALIDATION_CONCURRENCY
      ? Number(process.env.VALIDATION_CONCURRENCY)
      : undefined;
    this.concurrency = computeConcurrencyLimit(options?.concurrency ?? envConcurrency);
  }

  isPending(id: ProviderId): boolean {
    return this.pendingIds.has(id);
  }

  async waitForProvider(id: ProviderId): Promise<ProviderValidationResult | undefined> {
    if (!this.pendingIds.has(id)) {
      return this.resultsMap.get(id);
    }
    await new Promise<void>((resolve) => {
      const list = this.waiters.get(id) ?? [];
      list.push(resolve);
      this.waiters.set(id, list);
    });
    return this.resultsMap.get(id);
  }

  async waitForAll(): Promise<void> {
    if (this.activeRun) {
      await this.activeRun;
    }
  }

  getSnapshot(): ValidationQueueSnapshot {
    return {
      running: this.running,
      concurrency: this.concurrency,
      total: Object.keys(this.config.providers).length,
      verifiedCount: this.verifiedQueue.length,
      staleCount: this.staleQueue.length,
      pendingCount: this.pendingIds.size,
      verified: [...this.verifiedQueue],
      stale: [...this.staleQueue],
    };
  }

  private recordResult(result: ProviderValidationResult): void {
    this.resultsMap.set(result.id, result);
    if (result.active) {
      this.verifiedQueue.push(result);
    } else {
      this.staleQueue.push(result);
    }
    this.pendingIds.delete(result.id);
    const list = this.waiters.get(result.id);
    if (list) {
      this.waiters.delete(result.id);
      for (const resolve of list) resolve();
    }
  }

  start(): Promise<void> {
    if (this.activeRun) {
      return this.activeRun;
    }

    this.resultsMap.clear();
    this.verifiedQueue.length = 0;
    this.staleQueue.length = 0;
    this.pendingIds.clear();

    const allProviders = Object.values(this.config.providers);
    const networkQueue: ProviderConfig[] = [];
    const nowIso = new Date().toISOString();

    // Fast-path unconfigured/invalid URLs directly into staleQueue without taking worker slots
    for (const provider of allProviders) {
      if (!isValidHttpUrl(provider.baseURL)) {
        this.recordResult({
          id: provider.id,
          name: provider.name,
          active: false,
          status: "skipped",
          authMode: "none",
          baseURL: provider.baseURL,
          reason: provider.baseURL ? "Invalid endpoint URL" : "Endpoint not provided",
          checkedAt: nowIso,
        });
      } else {
        this.pendingIds.add(provider.id);
        networkQueue.push(provider);
      }
    }

    if (networkQueue.length === 0) {
      this.running = false;
      return Promise.resolve();
    }

    this.running = true;
    let cursor = 0;
    const workerCount = Math.min(this.concurrency, networkQueue.length);

    this.activeRun = (async () => {
      const workers = Array.from({ length: workerCount }, async () => {
        while (cursor < networkQueue.length) {
          const provider = networkQueue[cursor++];
          const result = await validateProvider(provider, {
            defaultModel: this.config.defaultModel,
            probe: this.probe,
          });
          this.recordResult(result);
        }
      });

      try {
        await Promise.all(workers);
      } finally {
        this.running = false;
        this.activeRun = null;
      }
    })();

    return this.activeRun;
  }
}