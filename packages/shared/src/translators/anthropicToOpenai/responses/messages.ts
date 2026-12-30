import type Anthropic from "@anthropic-ai/sdk";
import type OpenAI from "openai";
import { mapFinishReasonToAnthropic } from "../../finishReasons.js";

function safeJsonParse(
  raw: string | undefined | null,
  fallback: Record<string, unknown> = {}
): Record<string, unknown> {
  if (!raw) return fallback;
  try {
    const parsed = JSON.parse(raw);
    return typeof parsed === "object" && parsed !== null ? parsed : fallback;
  } catch {
    return fallback;
  }
}

/**
 * Convert a non-streaming OpenAI ChatCompletion into an Anthropic Message response.
 * Reasoning is emitted as a thinking block; tool calls become tool_use blocks.
 */
export function openAIResponseToAnthropic(
  completion: OpenAI.Chat.ChatCompletion,
  requestedModel: string
): Anthropic.Message {
  const choice = completion.choices[0];
  const message = choice?.message as
    | (OpenAI.Chat.ChatCompletionMessage & {
        reasoning?: string | null;
        reasoning_content?: string | null;
      })
    | undefined;

  const content: Anthropic.ContentBlock[] = [];
  const reasoningText = message?.reasoning ?? message?.reasoning_content;

  if (reasoningText) {
    content.push({
      type: "thinking",
      thinking: reasoningText,
      signature: "gateway",
    });
  }

  if (message?.content) {
    content.push({
      type: "text",
      text: message.content,
      citations: null,
    });
  }

  if (message?.tool_calls?.length) {
    for (const tc of message.tool_calls) {
      if (tc.type === "function") {
        content.push({
          type: "tool_use",
          id: tc.id,
          name: tc.function.name,
          input: safeJsonParse(tc.function.arguments, {}),
          caller: { type: "direct" },
        });
      }
    }
  }

  if (content.length === 0) {
    content.push({ type: "text", text: "", citations: null });
  }

  const cachedTokens = completion.usage?.prompt_tokens_details?.cached_tokens ?? 0;

  return {
    id: completion.id.startsWith("msg_") ? completion.id : `msg_${completion.id}`,
    type: "message",
    role: "assistant",
    model: requestedModel || completion.model,
    container: null,
    content,
    diagnostics: null,
    stop_details: null,
    stop_reason: mapFinishReasonToAnthropic(choice?.finish_reason),
    stop_sequence: null,
    usage: {
      input_tokens: completion.usage?.prompt_tokens ?? 0,
      output_tokens: completion.usage?.completion_tokens ?? 0,
      cache_creation: null,
      cache_creation_input_tokens: 0,
      cache_read_input_tokens: cachedTokens,
      inference_geo: null,
      output_tokens_details: null,
      server_tool_use: null,
      service_tier: "standard",
      speed: null,
    },
  };
}