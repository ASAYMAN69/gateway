import type Anthropic from "@anthropic-ai/sdk";
import type OpenAI from "openai";
import { mapAnthropicStopReason } from "./stopReasons.js";

/**
 * Convert an Anthropic Message response into an OpenAI ChatCompletion response.
 * Thinking blocks are folded into the OpenAI reasoning/reasoning_content fields.
 */
export function anthropicResponseToOpenAI(
  msg: Anthropic.Message,
  requestedModel: string
): OpenAI.Chat.ChatCompletion {
  const textParts: string[] = [];
  const thinkingParts: string[] = [];
  const toolCalls: OpenAI.Chat.ChatCompletionMessageToolCall[] = [];

  for (const block of msg.content) {
    if (block.type === "text") {
      textParts.push(block.text);
    } else if (block.type === "thinking") {
      thinkingParts.push(block.thinking);
    } else if (block.type === "tool_use") {
      toolCalls.push({
        id: block.id,
        type: "function",
        function: {
          name: block.name,
          arguments: JSON.stringify(block.input ?? {}),
        },
      });
    }
  }

  const message: OpenAI.Chat.ChatCompletionMessage & {
    reasoning?: string;
    reasoning_content?: string;
  } = {
    role: "assistant",
    content: textParts.length > 0 ? textParts.join("") : null,
    refusal: null,
  };
  if (thinkingParts.length > 0) {
    const joinedThinking = thinkingParts.join("\n");
    message.reasoning = joinedThinking;
    message.reasoning_content = joinedThinking;
  }
  if (toolCalls.length > 0) {
    message.tool_calls = toolCalls;
  }

  const promptTokens = msg.usage?.input_tokens ?? 0;
  const completionTokens = msg.usage?.output_tokens ?? 0;

  return {
    id: msg.id,
    object: "chat.completion",
    created: Math.floor(Date.now() / 1000),
    model: requestedModel || msg.model,
    choices: [
      {
        index: 0,
        message,
        logprobs: null,
        finish_reason: mapAnthropicStopReason(msg.stop_reason),
      },
    ],
    usage: {
      prompt_tokens: promptTokens,
      completion_tokens: completionTokens,
      total_tokens: promptTokens + completionTokens,
    },
  };
}

