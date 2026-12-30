import type Anthropic from "@anthropic-ai/sdk";
import type OpenAI from "openai";

/**
 * Map an Anthropic stop reason back to the OpenAI `finish_reason`.
 * Shared by the non-streaming and streaming Anthropic-to-OpenAI response builders.
 */
export function mapAnthropicStopReason(
  reason: Anthropic.StopReason | null
): OpenAI.Chat.ChatCompletion.Choice["finish_reason"] {
  switch (reason) {
    case "end_turn":
    case "stop_sequence":
      return "stop";
    case "max_tokens":
      return "length";
    case "tool_use":
      return "tool_calls";
    case "refusal":
      return "content_filter";
    default:
      return "stop";
  }
}