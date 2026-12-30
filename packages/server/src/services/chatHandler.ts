import type { Request, Response } from "express";
import {
  isTransientError,
  type GatewayConfig,
  type ProviderId,
  type ProviderValidationResult,
} from "@gateway/shared";
import { attachDisconnectAbort, sendUpstreamError } from "../middleware/auth.js";
import type { ModelCache } from "./modelCache.js";
import type { ProviderValidationQueue } from "./providerValidator.js";
import type { UsageTracker } from "./usageTracker.js";
import { detectRequestFormat, type ProtocolFormat } from "../chat/format/detectRequestFormat.js";
import {
  createOpenAIStreamWithUsage,
  isStreamOptionsUnsupported,
} from "../chat/executors/openaiStream.js";
import { initSSE } from "../chat/stream/sseWriter.js";
import { prepareTargetAndGate, type FailoverCandidate } from "../chat/runtime/resolveTargetAndGate.js";
import { executeAnthropicCandidate } from "../chat/executors/anthropicExecutor.js";
import { executeOpenAICompatCandidate } from "../chat/executors/openaiExecutor.js";
import { executeDeepAICandidate } from "../chat/executors/deepaiExecutor.js";

export { initSSE, isStreamOptionsUnsupported, createOpenAIStreamWithUsage, detectRequestFormat };

export type { ProtocolFormat };

export async function handleUnifiedChat(
  req: Request,
  res: Response,
  deps: {
    config: GatewayConfig;
    defaultFormat: ProtocolFormat;
    validationResults?: Map<ProviderId, ProviderValidationResult>;
    validationQueue?: ProviderValidationQueue;
    usageTracker?: UsageTracker;
    modelCache?: ModelCache;
  }
): Promise<void> {
  const { config, defaultFormat, validationResults, validationQueue, usageTracker, modelCache } =
    deps;
  const rawBody = req.body as Record<string, unknown> | undefined;

  if (!rawBody || !Array.isArray(rawBody.messages) || rawBody.messages.length === 0) {
    res.locals.responseFormat = defaultFormat;
    sendUpstreamError(
      req,
      res,
      { status: 400, message: "Request body must include a non-empty 'messages' array" },
      400
    );
    return;
  }

  const format = detectRequestFormat(req, rawBody, defaultFormat);
  res.locals.responseFormat = format;

  const requestedModel = typeof rawBody.model === "string" ? rawBody.model : undefined;
  const headerProvider =
    typeof req.headers["x-provider"] === "string" ? req.headers["x-provider"] : undefined;

  const prepared = await prepareTargetAndGate(
    req,
    res,
    config,
    requestedModel,
    headerProvider,
    validationResults,
    validationQueue,
    modelCache
  );
  if (!prepared.ok) return;

  const { target, failover } = prepared;
  const candidates: FailoverCandidate[] = [
    { provider: target.provider, model: target.model },
    ...failover,
  ];

  const { signal, cleanup } = attachDisconnectAbort(res);

  try {
    for (let i = 0; i < candidates.length; i += 1) {
      const { provider, model } = candidates[i];

      const outcome =
        provider.id === "deepai"
          ? await executeDeepAICandidate({
              res,
              format,
              rawBody,
              requestedModel,
              provider,
              model,
              isStream: Boolean(rawBody.stream),
              usageTracker,
              signal,
            })
          : provider.type === "anthropic"
          ? await executeAnthropicCandidate({
              res,
              format,
              rawBody,
              requestedModel,
              provider,
              model,
              isStream: Boolean(rawBody.stream),
              validationResults,
              usageTracker,
              signal,
            })
          : await executeOpenAICompatCandidate({
              req,
              res,
              format,
              rawBody,
              requestedModel,
              provider,
              model,
              isStream: Boolean(rawBody.stream),
              validationResults,
              usageTracker,
              signal,
            });

      if (outcome.kind === "ok") return;

      const err = outcome.error;
      if (signal.aborted) return;
      if (!res.headersSent && i < candidates.length - 1 && isTransientError(err)) continue;
      sendUpstreamError(req, res, err);
      return;
    }

    sendUpstreamError(req, res, new Error("No candidate provider was attempted"));
  } finally {
    cleanup();
  }
}