import type OpenAI from "openai";
import type Anthropic from "@anthropic-ai/sdk";
import {
  anthropicRequestToOpenAI,
  withOpenAIProvider,
  type ProviderConfig,
  type ProviderId,
  type ProviderValidationResult,
} from "@gateway/shared";
import type { ProtocolFormat } from "../format/detectRequestFormat.js";

export type ExecInput = {
  provider: ProviderConfig;
  model: string;
  format: ProtocolFormat;
  validationResults?: Map<ProviderId, ProviderValidationResult>;
  signal?: AbortSignal;
};

export type StreamResult = AsyncIterable<OpenAI.Chat.ChatCompletionChunk>;

export function isStreamOptionsUnsupported(err: unknown): boolean {
  const msg = String((err as { message?: string })?.message ?? "").toLowerCase();
  const status = (err as { status?: number })?.status;
  return (
    (status === 400 || status === 422) &&
    (msg.includes("stream_options") || msg.includes("include_usage"))
  );
}

/**
 * Create a streaming chat completion from an OpenAI-compatible provider, adding
 * `stream_options.include_usage` by default and falling back to a plain stream
 * when the provider rejects the option.
 */
export async function createOpenAIStreamWithUsage(
  provider: ProviderConfig,
  params: OpenAI.Chat.ChatCompletionCreateParams,
  options?: {
    validationResults?: Map<ProviderId, ProviderValidationResult>;
    signal?: AbortSignal;
  }
): Promise<StreamResult> {
  const withUsage: OpenAI.Chat.ChatCompletionCreateParamsStreaming = {
    ...params,
    stream: true,
    stream_options: params.stream_options ?? { include_usage: true },
  };
  try {
    return await withOpenAIProvider(
      provider,
      (client) => client.chat.completions.create(withUsage, { signal: options?.signal }),
      options
    );
  } catch (err) {
    if (!params.stream_options && isStreamOptionsUnsupported(err)) {
      return await withOpenAIProvider(
        provider,
        (client) =>
          client.chat.completions.create({ ...params, stream: true }, { signal: options?.signal }),
        options
      );
    }
    throw err;
  }
}

/** Build an OpenAI chat-completion request, translating an Anthropic body when needed. */
export function buildOpenAIChatRequest(
  rawBody: Record<string, unknown>,
  model: string,
  format: ProtocolFormat
): OpenAI.Chat.ChatCompletionCreateParams {
  return format === "anthropic"
    ? anthropicRequestToOpenAI(
        rawBody as unknown as Anthropic.MessageCreateParams,
        model
      )
    : {
        ...(rawBody as unknown as OpenAI.Chat.ChatCompletionCreateParams),
        model,
      };
}