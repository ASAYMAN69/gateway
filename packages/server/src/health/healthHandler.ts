import type { Request, Response } from "express";
import type {
  GatewayConfig,
  ProviderId,
  ProviderValidationResult,
} from "@gateway/shared";
import { isGatewayAuthorized } from "../middleware/auth.js";
import type { ProviderValidationQueue } from "../services/providerValidator.js";

export interface HealthHandlerOptions {
  config: GatewayConfig;
  startedAtMs: number;
  validationQueue?: ProviderValidationQueue;
  validationResults: Map<ProviderId, ProviderValidationResult>;
  authKeyStore: Parameters<typeof isGatewayAuthorized>[1];
}

interface QueuesSummary {
  running: boolean;
  concurrency: number;
  total: number;
  verified: number;
  stale: number;
  pending: number;
}

export function buildQueuesSummary(
  queue: ProviderValidationQueue | undefined,
  total: number,
  validated: ProviderValidationResult[]
): QueuesSummary {
  const queueSnapshot = queue?.getSnapshot();
  if (queueSnapshot) {
    return {
      running: queueSnapshot.running,
      concurrency: queueSnapshot.concurrency,
      total: queueSnapshot.total,
      verified: queueSnapshot.verifiedCount,
      stale: queueSnapshot.staleCount,
      pending: queueSnapshot.pendingCount,
    };
  }
  return {
    running: false,
    concurrency: 0,
    total,
    verified: validated.filter((v) => v.active).length,
    stale: validated.filter((v) => !v.active).length,
    pending: 0,
  };
}

export function buildHealthPayload(
  options: HealthHandlerOptions,
  queues: QueuesSummary,
  isAuthed: boolean
): Record<string, unknown> {
  if (!isAuthed) {
    // Unauthenticated callers only receive safe liveness + queue counts
    // (no secrets or upstream URLs)
    return {
      status: "ok",
      uptimeSeconds: Math.floor((Date.now() - options.startedAtMs) / 1000),
      queues,
    };
  }

  const providers = Object.values(options.config.providers).map((p) => {
    const validation = options.validationResults.get(p.id);
    return {
      id: p.id,
      type: p.type,
      baseURL: p.baseURL,
      configured: Boolean(p.apiKey || p.anonymousFallback),
      ...(validation
        ? {
            active: validation.active,
            status: validation.status,
            authMode: validation.authMode,
            reason: validation.reason,
            checkedAt: validation.checkedAt,
          }
        : {}),
    };
  });

  return {
    status: "ok",
    uptimeSeconds: Math.floor((Date.now() - options.startedAtMs) / 1000),
    defaultProvider: options.config.defaultProvider,
    queues,
    ...(options.validationQueue
      ? {
          verifiedQueue: options.validationQueue.getSnapshot().verified,
          staleQueue: options.validationQueue.getSnapshot().stale,
        }
      : {}),
    providers,
  };
}

export function healthHandler(
  req: Request,
  res: Response,
  options: HealthHandlerOptions
): void {
  const queues = buildQueuesSummary(
    options.validationQueue,
    Object.keys(options.config.providers).length,
    Array.from(options.validationResults.values())
  );

  // Unauthenticated liveness & health-check endpoints for PaaS / load balancers
  res.json(buildHealthPayload(options, queues, isGatewayAuthorized(req, options.authKeyStore)));
}