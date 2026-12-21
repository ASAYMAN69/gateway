import { timingSafeEqual } from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import type { GatewayConfig, ProviderId, ProviderValidationResult } from "@gateway/shared";

export function isAnthropicRequest(req: Request, res?: Response): boolean {
  if (res?.locals?.responseFormat === "anthropic") return true;
  if (res?.locals?.responseFormat === "openai") return false;
  return (
    Boolean(req.headers["anthropic-version"]) ||
    req.originalUrl.startsWith("/anthropic") ||
    req.originalUrl.includes("/messages")
  );
}

export function extractGatewayToken(req: Request): string {
  const authHeader = req.headers.authorization;
  const bearerMatch = authHeader ? /^bearer\s+(.+)$/i.exec(authHeader.trim()) : null;
  const bearer = bearerMatch?.[1]?.trim() || "";
  const xApiKey = typeof req.headers["x-api-key"] === "string" ? req.headers["x-api-key"].trim() : "";
  return bearer || xApiKey;
}

export interface AuthKeyStore {
  readonly keyBuffers: readonly Buffer[];
}

export function buildAuthKeyStore(config: GatewayConfig): AuthKeyStore {
  const uniqueKeys = Array.from(
    new Set(
      config.gatewayApiKeys?.length
        ? config.gatewayApiKeys
        : config.gatewayApiKey
          ? [config.gatewayApiKey]
          : []
    )
  );
  return {
    keyBuffers: uniqueKeys.map((k) => Buffer.from(k, "utf8")),
  };
}

function isAuthKeyStore(value: GatewayConfig | AuthKeyStore): value is AuthKeyStore {
  return "keyBuffers" in value;
}

function constantTimeBufferMatch(candidate: string, keyBuffers: readonly Buffer[]): boolean {
  const candidateBuf = Buffer.from(candidate, "utf8");
  let matched = false;
  for (const keyBuf of keyBuffers) {
    if (keyBuf.length === candidateBuf.length && timingSafeEqual(candidateBuf, keyBuf)) {
      matched = true;
    }
  }
  return matched;
}

export function isGatewayAuthorized(
  req: Request,
  configOrStore: GatewayConfig | AuthKeyStore
): boolean {
  const keyStore = isAuthKeyStore(configOrStore)
    ? configOrStore
    : buildAuthKeyStore(configOrStore);
  // Fail closed: never allow anonymous/unauthenticated requests to the server
  if (keyStore.keyBuffers.length === 0) return false;
  const token = extractGatewayToken(req);
  if (!token) return false;
  return constantTimeBufferMatch(token, keyStore.keyBuffers);
}

export function attachDisconnectAbort(res: Response): {
  signal: AbortSignal;
  cleanup: () => void;
} {
  const controller = new AbortController();
  const onClose = () => {
    if (!res.writableFinished) {
      controller.abort();
    }
  };
  res.on("close", onClose);
  return {
    signal: controller.signal,
    cleanup: () => {
      res.off("close", onClose);
    },
  };
}

export function sendUpstreamError(
  req: Request,
  res: Response,
  err: unknown,
  fallbackStatus = 500
): void {
  const anyErr = err as {
    status?: number;
    message?: string;
    error?: { message?: string; type?: string; code?: string };
  };
  const status = typeof anyErr?.status === "number" ? anyErr.status : fallbackStatus;
  const message = anyErr?.error?.message || anyErr?.message || "Upstream provider error";

  if (res.headersSent) {
    if (!res.writableEnded) {
      if (isAnthropicRequest(req, res)) {
        res.write(
          `event: error\ndata: ${JSON.stringify({
            type: "error",
            error: { type: "api_error", message },
          })}\n\n`
        );
      } else {
        res.write(`data: ${JSON.stringify({ error: { message } })}\n\n`);
      }
      res.end();
    }
    return;
  }

  if (isAnthropicRequest(req, res)) {
    res.status(status).json({
      type: "error",
      error: {
        type:
          status === 401
            ? "authentication_error"
            : status === 400
              ? "invalid_request_error"
              : "api_error",
        message,
      },
    });
    return;
  }

  res.status(status).json({
    error: {
      message,
      type:
        status === 401
          ? "authentication_error"
          : status === 400
            ? "invalid_request_error"
            : "upstream_error",
      code: anyErr?.error?.code ?? null,
    },
  });
}

export function createAuthMiddleware(configOrStore: GatewayConfig | AuthKeyStore) {
  const keyStore = isAuthKeyStore(configOrStore)
    ? configOrStore
    : buildAuthKeyStore(configOrStore);

  return (req: Request, res: Response, next: NextFunction): void => {
    if (!isGatewayAuthorized(req, keyStore)) {
      sendUpstreamError(req, res, { status: 401, message: "Invalid gateway API key" }, 401);
      return;
    }

    next();
  };
}

export function ensureProviderActive(
  req: Request,
  res: Response,
  providerId: ProviderId,
  validationResults?: Map<ProviderId, ProviderValidationResult>
): boolean {
  if (!validationResults || validationResults.size === 0) return true;
  const result = validationResults.get(providerId);
  if (!result || result.active) return true;

  const status = result.status === "unauthenticated" ? 401 : 503;
  sendUpstreamError(
    req,
    res,
    {
      status,
      message: `Provider '${providerId}' is disabled for this server run (${result.status}: ${result.reason})`,
    },
    status
  );
  return false;
}
