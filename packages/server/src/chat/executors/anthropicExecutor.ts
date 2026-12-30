import type { Response } from "express";
import type Anthropic from "@anthropic-ai/sdk";
import type OpenAI from "openai";
import {
  anthropicResponseToOpenAI,
  openAIRequestToAnthropic,
  streamAnthropicToOpenAISSE,
  withAnthropicProvider,
  type ProviderConfig,
  type ProviderId,
  type ProviderValidationResult,
} from "@gateway/shared";
import type { UsageTracker } from "../../services/usageTracker.js";
import type { ProtocolFormat } from "../format/detectRequestFormat.js";
import { initSSE } from "../stream/sseWriter.js";
import { createUsageState } from "../stream/usageState.js";

export type AnthropicExecInput = {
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

export async function executeAnthropicCandidate(
  input: AnthropicExecInput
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

  const anthropicReq: Anthropic.MessageCreateParams =
    format === "openai"
      ? openAIRequestToAnthropic(
          rawBody as unknown as OpenAI.Chat.ChatCompletionCreateParams,
          model
        )
      : {
          ...(rawBody as unknown as Anthropic.MessageCreateParams),
          model,
        };

  try {
    if (isStream) {
      const stream = await withAnthropicProvider(
        provider,
        (client) => client.messages.create({ ...anthropicReq, stream: true }, { signal }),
        { validationResults, signal }
      );
      initSSE(res);
      const usage = createUsageState(usageTracker, provider.id);

      if (format === "openai") {
        await streamAnthropicToOpenAISSE(stream, requestedModel || model, (chunk) => {
          if (chunk !== "[DONE]" && chunk.usage) {
            usage.state.inputTokens = chunk.usage.prompt_tokens ?? usage.state.inputTokens;
            usage.state.outputTokens = chunk.usage.completion_tokens ?? usage.state.outputTokens;
          }
          if (signal.aborted || res.writableEnded) return;
          res.write(
            chunk === "[DONE]" ? "data: [DONE]\n\n" : `data: ${JSON.stringify(chunk)}\n\n`
          );
        });
        usage.record();
        if (!signal.aborted && !res.writableEnded) res.end();
        return { kind: "ok" };
      }

      for await (const event of stream) {
        if (event.type === "message_start") {
          usage.state.inputTokens = event.message.usage?.input_tokens ?? usage.state.inputTokens;
        } else if (event.type === "message_delta") {
          usage.state.outputTokens = event.usage?.output_tokens ?? usage.state.outputTokens;
        }
        if (signal.aborted || res.writableEnded) break;
        res.write(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`);
      }
      usage.record();
      if (!signal.aborted && !res.writableEnded) res.end();
      return { kind: "ok" };
    }

    const msg = await withAnthropicProvider(
      provider,
      (client) => client.messages.create({ ...anthropicReq, stream: false }, { signal }),
      { validationResults, signal }
    );
    usageTracker?.record({
      provider: provider.id,
      inputTokens: msg.usage?.input_tokens,
      outputTokens: msg.usage?.output_tokens,
    });
    res.json(
      format === "openai" ? anthropicResponseToOpenAI(msg, requestedModel || model) : msg
    );
    return { kind: "ok" };
  } catch (err) {
    usageTracker?.record({ provider: provider.id, error: true });
    return { kind: "error", error: err };
  }
}