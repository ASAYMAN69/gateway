import os from "node:os";

export function computeConcurrencyLimit(
  override?: number,
  freeMemBytes: number = os.freemem()
): number {
  if (typeof override === "number" && Number.isFinite(override) && override >= 1) {
    return Math.min(100, Math.floor(override));
  }
  const freeMb = Math.floor(freeMemBytes / (1024 * 1024));
  // Scale between 4 and 50 concurrent probes based on available free RAM (~16 MB headroom per slot)
  return Math.max(4, Math.min(50, Math.floor(freeMb / 16)));
}

export function isValidHttpUrl(rawUrl: string): boolean {
  if (!rawUrl) return false;
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}