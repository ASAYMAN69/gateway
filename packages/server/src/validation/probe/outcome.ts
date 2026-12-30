import type { ProviderConfig } from "@gateway/shared";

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