import type { NextFunction, Request, Response } from "express";
import type { GatewayConfig, ProviderId, ProviderValidationResult } from "@gateway/shared";

export function isAnthropicRequest(req: Request): boolean {
  return (
    Boolean(req.headers["anthropic-version"]) ||
    req.originalUrl.startsWith("/anthropic") ||
    req.originalUrl.includes("/messages")
  );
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
      res.write(`data: ${JSON.stringify({ error: { message } })}\n\n`);
      res.end();
    }
    return;
  }

  if (isAnthropicRequest(req)) {
    res.status(status).json({
      type: "error",
      error: {
        type: status === 401 ? "authentication_error" : "api_error",
        message,
      },
    });
    return;
  }

  res.status(status).json({
    error: {
      message,
      type: status === 401 ? "authentication_error" : "upstream_error",
      code: anyErr?.error?.code ?? null,
    },
  });
}

export function createAuthMiddleware(config: GatewayConfig) {
  const allowedKeys = new Set(
    config.gatewayApiKeys?.length
      ? config.gatewayApiKeys
      : config.gatewayApiKey
        ? [config.gatewayApiKey]
        : []
  );

  return (req: Request, res: Response, next: NextFunction): void => {
    if (allowedKeys.size === 0) {
      next();
      return;
    }

    const authHeader = req.headers.authorization;
    const bearer = authHeader?.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
    const xApiKey = typeof req.headers["x-api-key"] === "string" ? req.headers["x-api-key"].trim() : "";
    const token = bearer || xApiKey;

    if (!token || !allowedKeys.has(token)) {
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
  if (!validationResults) return true;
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
