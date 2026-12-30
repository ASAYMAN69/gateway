import type { ProviderId } from "@gateway/shared";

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