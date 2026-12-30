import type Anthropic from "@anthropic-ai/sdk";
import type OpenAI from "openai";
import { blocksToOpenAIContentParts, extractToolResultContent } from "./content/blocks.js";
import {
  mapScalarParams,
  mapMetadataUser,
  mapReasoningEffort,
  mapResponseFormat,
  mapStopSequences,
  mapToolChoice,
  mapTools,
} from "./params/mapping.js";

/**
 * Convert an Anthropic Messages API request into an OpenAI Chat Completions request.
 * Tool results are emitted as separate `tool` messages; remaining content becomes
 * user message parts; assistant blocks become text plus tool calls.
 */
export function anthropicRequestToOpenAI(
  req: Anthropic.MessageCreateParams,
  resolvedModel: string
): OpenAI.Chat.ChatCompletionCreateParams {
  const messages: OpenAI.Chat.ChatCompletionMessageParam[] = [];

  if (req.system) {
    const systemText =
      typeof req.system === "string"
        ? req.system
        : req.system
            .filter((b): b is Anthropic.TextBlockParam => b.type === "text")
            .map((b) => b.text)
            .join("\n");
    if (systemText) {
      messages.push({ role: "system", content: systemText });
    }
  }

  for (const msg of req.messages) {
    if (typeof msg.content === "string") {
      messages.push({ role: msg.role, content: msg.content });
      continue;
    }

    if (msg.role === "user") {
      const toolResults = msg.content.filter(
        (b): b is Anthropic.ToolResultBlockParam => b.type === "tool_result"
      );
      for (const tr of toolResults) {
        messages.push({
          role: "tool",
          tool_call_id: tr.tool_use_id,
          content: extractToolResultContent(
            tr.content as string | Anthropic.ContentBlockParam[],
            tr.is_error
          ),
        });
      }

      const remaining = msg.content.filter((b) => b.type !== "tool_result");
      if (remaining.length > 0) {
        const parts = blocksToOpenAIContentParts(remaining);
        if (parts.length === 1 && parts[0].type === "text") {
          messages.push({ role: "user", content: parts[0].text });
        } else if (parts.length > 0) {
          messages.push({ role: "user", content: parts });
        }
      }
    } else {
      // assistant
      const textParts: string[] = [];
      const toolCalls: OpenAI.Chat.ChatCompletionMessageToolCall[] = [];

      for (const block of msg.content) {
        if (block.type === "text") {
          textParts.push(block.text);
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

      const assistantMsg: OpenAI.Chat.ChatCompletionAssistantMessageParam = {
        role: "assistant",
        content: textParts.length > 0 ? textParts.join("\n") : null,
      };
      if (toolCalls.length > 0) {
        assistantMsg.tool_calls = toolCalls;
      }
      messages.push(assistantMsg);
    }
  }

  const openaiReq: OpenAI.Chat.ChatCompletionCreateParams = {
    model: resolvedModel,
    messages,
    max_tokens: req.max_tokens,
    stream: Boolean(req.stream),
  };

  mapScalarParams(
    req as Anthropic.MessageCreateParams & {
      temperature?: number;
      top_p?: number;
      top_k?: number;
      seed?: number;
      frequency_penalty?: number;
      presence_penalty?: number;
      response_format?: OpenAI.Chat.ChatCompletionCreateParams["response_format"];
    },
    openaiReq
  );
  mapMetadataUser(req, openaiReq);
  mapStopSequences(req, openaiReq);
  mapReasoningEffort(req, openaiReq);
  mapResponseFormat(req, openaiReq);
  mapTools(req, openaiReq);
  mapToolChoice(req, openaiReq);

  return openaiReq;
}

export { mapFinishReasonToAnthropic } from "../finishReasons.js";
export { openAIResponseToAnthropic } from "./responses/messages.js";
export { streamOpenAIToAnthropicSSE } from "./stream/openaiToAnthropic.js";
export { blocksToOpenAIContentParts, extractToolResultContent } from "./content/blocks.js";
export {
  mapScalarParams,
  mapMetadataUser,
  mapReasoningEffort,
  mapResponseFormat,
  mapStopSequences,
  mapToolChoice,
  mapTools,
} from "./params/mapping.js";