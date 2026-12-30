import type Anthropic from "@anthropic-ai/sdk";
import type OpenAI from "openai";

/**
 * Copy the scalar request parameters that have an OpenAI equivalent onto
 * the translated request, skipping values left undefined.
 */
export function mapScalarParams(
  req: Anthropic.MessageCreateParams & {
    temperature?: number;
    top_p?: number;
    top_k?: number;
    seed?: number;
    frequency_penalty?: number;
    presence_penalty?: number;
    response_format?: OpenAI.Chat.ChatCompletionCreateParams["response_format"];
  },
  openaiReq: OpenAI.Chat.ChatCompletionCreateParams
): void {
  if (req.temperature !== undefined) openaiReq.temperature = req.temperature;
  if (req.top_p !== undefined) openaiReq.top_p = req.top_p;
  if (req.seed !== undefined) openaiReq.seed = req.seed;
  if (req.frequency_penalty !== undefined) {
    openaiReq.frequency_penalty = req.frequency_penalty;
  }
  if (req.presence_penalty !== undefined) {
    openaiReq.presence_penalty = req.presence_penalty;
  }
  if (req.response_format !== undefined) {
    openaiReq.response_format = req.response_format;
  }
  if (req.top_k !== undefined) {
    (openaiReq as unknown as Record<string, unknown>).top_k = req.top_k;
  }
}

/**
 * Map Anthropic `metadata.user_id` onto the OpenAI `user` field.
 */
export function mapMetadataUser(
  req: Anthropic.MessageCreateParams,
  openaiReq: OpenAI.Chat.ChatCompletionCreateParams
): void {
  if (req.metadata?.user_id) {
    openaiReq.user = req.metadata.user_id;
  }
}

/**
 * Map Anthropic `stop_sequences` onto the OpenAI `stop` field when present.
 */
export function mapStopSequences(
  req: Anthropic.MessageCreateParams,
  openaiReq: OpenAI.Chat.ChatCompletionCreateParams
): void {
  if (req.stop_sequences?.length) openaiReq.stop = req.stop_sequences;
}

/**
 * Map Anthropic thinking configuration (or output_config.effort) onto the
 * OpenAI `reasoning_effort` field. output_config.effort wins when both set.
 */
export function mapReasoningEffort(
  req: Anthropic.MessageCreateParams,
  openaiReq: OpenAI.Chat.ChatCompletionCreateParams
): void {
  if (req.thinking) {
    if (req.thinking.type === "disabled") {
      openaiReq.reasoning_effort = "none";
    } else if (req.thinking.type === "adaptive") {
      openaiReq.reasoning_effort = "medium";
    } else if (req.thinking.type === "enabled") {
      const budget = req.thinking.budget_tokens;
      openaiReq.reasoning_effort =
        budget <= 2048 ? "low" : budget <= 8192 ? "medium" : "high";
    }
  }

  if (req.output_config?.effort) {
    const effort = req.output_config.effort;
    openaiReq.reasoning_effort = effort === "max" ? "high" : effort;
  }
}

/**
 * Map Anthropic `output_config.format` json_schema onto an OpenAI json_schema
 * response_format when no response_format was already provided.
 */
export function mapResponseFormat(
  req: Anthropic.MessageCreateParams,
  openaiReq: OpenAI.Chat.ChatCompletionCreateParams
): void {
  if (req.output_config?.format?.type === "json_schema" && !openaiReq.response_format) {
    openaiReq.response_format = {
      type: "json_schema",
      json_schema: {
        name: "structured_output",
        schema: req.output_config.format.schema,
      },
    };
  }
}

/**
 * Map Anthropic tools onto OpenAI function tools.
 */
export function mapTools(
  req: Anthropic.MessageCreateParams,
  openaiReq: OpenAI.Chat.ChatCompletionCreateParams
): void {
  if (req.tools?.length) {
    openaiReq.tools = req.tools
      .filter((t): t is Anthropic.Tool => "input_schema" in t)
      .map((t) => ({
        type: "function" as const,
        function: {
          name: t.name,
          ...(t.description ? { description: t.description } : {}),
          parameters: t.input_schema as Record<string, unknown>,
        },
      }));
  }
}

/**
 * Map Anthropic tool_choice onto the OpenAI tool_choice / parallel_tool_calls.
 */
export function mapToolChoice(
  req: Anthropic.MessageCreateParams,
  openaiReq: OpenAI.Chat.ChatCompletionCreateParams
): void {
  if (!req.tool_choice) return;

  if (req.tool_choice.type === "auto") {
    openaiReq.tool_choice = "auto";
  } else if (req.tool_choice.type === "any") {
    openaiReq.tool_choice = "required";
  } else if (req.tool_choice.type === "none") {
    openaiReq.tool_choice = "none";
  } else if (req.tool_choice.type === "tool") {
    openaiReq.tool_choice = {
      type: "function",
      function: { name: req.tool_choice.name },
    };
  }

  if (
    "disable_parallel_tool_use" in req.tool_choice &&
    req.tool_choice.disable_parallel_tool_use
  ) {
    openaiReq.parallel_tool_calls = false;
  }
}