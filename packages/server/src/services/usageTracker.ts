import type { ProviderId } from "@gateway/shared";

export interface ProviderUsageStats {
  requests: number;
  errors: number;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
}

export interface UsageSnapshot {
  startedAt: string;
  totals: ProviderUsageStats;
  byProvider: Partial<Record<ProviderId, ProviderUsageStats>>;
}

export interface UsageRecordInput {
  provider: ProviderId;
  inputTokens?: number;
  outputTokens?: number;
  error?: boolean;
}

export class UsageTracker {
  private readonly startedAt = new Date().toISOString();
  private readonly byProvider = new Map<ProviderId, ProviderUsageStats>();

  record(input: UsageRecordInput): void {
    const entry = this.byProvider.get(input.provider) ?? {
      requests: 0,
      errors: 0,
      inputTokens: 0,
      outputTokens: 0,
      totalTokens: 0,
    };

    const inTok = Math.max(0, input.inputTokens ?? 0);
    const outTok = Math.max(0, input.outputTokens ?? 0);

    entry.requests += 1;
    if (input.error) entry.errors += 1;
    entry.inputTokens += inTok;
    entry.outputTokens += outTok;
    entry.totalTokens += inTok + outTok;

    this.byProvider.set(input.provider, entry);
  }

  getSnapshot(): UsageSnapshot {
    const totals: ProviderUsageStats = {
      requests: 0,
      errors: 0,
      inputTokens: 0,
      outputTokens: 0,
      totalTokens: 0,
    };

    const byProvider: Partial<Record<ProviderId, ProviderUsageStats>> = {};
    for (const [id, stats] of this.byProvider.entries()) {
      byProvider[id] = { ...stats };
      totals.requests += stats.requests;
      totals.errors += stats.errors;
      totals.inputTokens += stats.inputTokens;
      totals.outputTokens += stats.outputTokens;
      totals.totalTokens += stats.totalTokens;
    }

    return {
      startedAt: this.startedAt,
      totals,
      byProvider,
    };
  }
}
