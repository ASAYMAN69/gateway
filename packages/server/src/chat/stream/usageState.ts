export type UsageState = {
  inputTokens: number;
  outputTokens: number;
};

export type UsageTrackerLike = {
  record: (entry: {
    provider: string;
    inputTokens?: number;
    outputTokens?: number;
    error?: boolean;
  }) => void;
};

export function createUsageState(
  usageTracker: UsageTrackerLike | undefined,
  providerId: string
): {
  state: UsageState;
  record(): void;
} {
  const state: UsageState = { inputTokens: 0, outputTokens: 0 };
  return {
    state,
    record() {
      usageTracker?.record({
        provider: providerId,
        inputTokens: state.inputTokens,
        outputTokens: state.outputTokens,
      });
    },
  };
}