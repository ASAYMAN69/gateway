import type { Response } from "express";
import type OpenAI from "openai";
import {
  openAIResponseToAnthropic,
  streamOpenAIToAnthropicSSE,
  withOpenAIProvider,
  type ProviderConfig,
  type ProviderId,
  type ProviderValidationResult,
} from "@gateway/shared";
import type { UsageTracker } from "../../services/usageTracker.js";
import type { ProtocolFormat } from "../format/detectRequestFormat.js";
import { initSSE, writeSSEEvent, writeSSEDone } from "../stream/sseWriter.js";
import { createUsageState } from "../stream/usageState.js";
import { buildOpenAIChatRequest, createOpenAIStreamWithUsage } from "./openaiStream.js";

export type OpenAIExecInput = {
  req: import("express").Request;
  res: Response;
  format: ProtocolFormat;
  rawBody: Record<string, unknown>;
  requestedModel: string | undefined;
  provider: ProviderConfig;
  model: string;
  isStream: boolean;
  validationResults?: Map<ProviderId, ProviderValidationResult>;
  usageTracker?: UsageTracker;
  signal: AbortSignal;
};

export type ExecOutcome =
  | { kind: "ok" }
  | { kind: "error"; error: unknown };

export async function executeOpenAICompatCandidate(
  input: OpenAIExecInput
): Promise<ExecOutcome> {
  const {
    res,
    format,
    rawBody,
    requestedModel,
    provider,
    model,
    isStream,
    validationResults,
    usageTracker,
    signal,
  } = input;

  const openaiReq = buildOpenAIChatRequest(rawBody, model, format);

  try {
    if (isStream) {
      const stream = await createOpenAIStreamWithUsage(provider, openaiReq, {
        validationResults,
        signal,
      });
      initSSE(res);
      const usage = createUsageState(usageTracker, provider.id);

      if (format === "anthropic") {
        await streamOpenAIToAnthropicSSE(stream, requestedModel || model, (eventName, data) => {
          if (eventName === "message_delta") {
            const u = (data as { usage?: { input_tokens?: number; output_tokens?: number } })
              .usage;
            usage.state.inputTokens = u?.input_tokens ?? usage.state.inputTokens;
            usage.state.outputTokens = u?.output_tokens ?? usage.state.outputTokens;
          }
          if (signal.aborted || res.writableEnded) return;
          writeSSEEvent(res, eventName, data);
        });
        usage.record();
        if (!signal.aborted && !res.writableEnded) res.end();
        return { kind: "ok" };
      }

      for await (const chunk of stream) {
        if (chunk.usage) {
          usage.state.inputTokens = chunk.usage.prompt_tokens ?? usage.state.inputTokens;
          usage.state.outputTokens = chunk.usage.completion_tokens ?? usage.state.outputTokens;
        }
        if (signal.aborted || res.writableEnded) break;
        writeSSEEvent(res, undefined, chunk);
      }
      usage.record();
      if (!signal.aborted && !res.writableEnded) {
        writeSSEDone(res);
        res.end();
      }
      return { kind: "ok" };
    }

    const completion = await withOpenAIProvider(
      provider,
      (client) => client.chat.completions.create({ ...openaiReq, stream: false }, { signal }),
      { validationResults, signal }
    );
    usageTracker?.record({
      provider: provider.id,
      inputTokens: completion.usage?.prompt_tokens,
      outputTokens: completion.usage?.completion_tokens,
    });
    res.json(
      format === "anthropic"
        ? openAIResponseToAnthropic(completion, requestedModel || model)
        : completion
    );
    return { kind: "ok" };
  } catch (err) {
    usageTracker?.record({ provider: provider.id, error: true });
    return { kind: "error", error: err };
  }
}