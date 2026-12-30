import type Anthropic from "@anthropic-ai/sdk";

/**
 * Map an OpenAI `finish_reason` to the equivalent Anthropic stop reason.
 * Shared by the non-streaming and streaming Anthropic response builders.
 */
export function mapFinishReasonToAnthropic(
  reason: string | null | undefined
): Anthropic.StopReason {
  switch (reason) {
    case "stop":
      return "end_turn";
    case "length":
      return "max_tokens";
    case "tool_calls":
    case "function_call":
      return "tool_use";
    case "content_filter":
      return "refusal";
    default:
      return "end_turn";
  }
}