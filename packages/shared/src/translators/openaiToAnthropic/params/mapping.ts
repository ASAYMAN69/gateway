import type Anthropic from "@anthropic-ai/sdk";
import type OpenAI from "openai";
import { contentPartsToAnthropicBlocks, pushMergedMessage } from "../content/blocks.js";

type ResponseFormat = OpenAI.Chat.ChatCompletionCreateParams["response_format"];

/**
 * Convert an OpenAI Chat Completions request into an Anthropic Messages API request.
 * Coalesces consecutive tool_result / same-role turns to satisfy Anthropic's strict
 * role alternation. System/developer messages are joined into `system`.
 */
export function openAIRequestToAnthropic(
  req: OpenAI.Chat.ChatCompletionCreateParams,
  resolvedModel: string
): Anthropic.MessageCreateParams {
  const systemParts: string[] = [];
  const messages: Anthropic.MessageParam[] = [];

  for (const msg of req.messages) {
    if (msg.role === "system" || msg.role === "developer") {
      const text =
        typeof msg.content === "string"
          ? msg.content
          : Array.isArray(msg.content)
            ? msg.content.map((p) => (p.type === "text" ? p.text : "")).join("\n")
            : "";
      if (text) systemParts.push(text);
      continue;
    }

    if (msg.role === "tool") {
      const text =
        typeof msg.content === "string"
          ? msg.content
          : Array.isArray(msg.content)
            ? msg.content.map((p) => (p.type === "text" ? p.text : "")).join("\n")
            : "";
      pushMergedMessage(messages, "user", [
        {
          type: "tool_result",
          tool_use_id: msg.tool_call_id,
          content: text,
        },
      ]);
      continue;
    }

    if (msg.role === "assistant") {
      const blocks: Anthropic.ContentBlockParam[] = [];
      if (typeof msg.content === "string") {
        if (msg.content) blocks.push({ type: "text", text: msg.content });
      } else if (Array.isArray(msg.content)) {
        for (const part of msg.content) {
          if (part.type === "text" && part.text) {
            blocks.push({ type: "text", text: part.text });
          } else if (part.type === "refusal" && part.refusal) {
            blocks.push({ type: "text", text: part.refusal });
          }
        }
      }

      if (msg.tool_calls?.length) {
        for (const tc of msg.tool_calls) {
          if (tc.type === "function") {
            let parsedInput: Record<string, unknown> = {};
            try {
              parsedInput = JSON.parse(tc.function.arguments || "{}");
            } catch {
              parsedInput = {};
            }
            blocks.push({
              type: "tool_use",
              id: tc.id,
              name: tc.function.name,
              input: parsedInput,
            });
          }
        }
      }

      pushMergedMessage(messages, "assistant", blocks);
      continue;
    }

    if (msg.role === "user") {
      pushMergedMessage(messages, "user", contentPartsToAnthropicBlocks(msg.content));
    }
  }

  const out: Anthropic.MessageCreateParams & {
    temperature?: number;
    top_p?: number;
    top_k?: number;
  } = {
    model: resolvedModel,
    max_tokens: req.max_completion_tokens ?? req.max_tokens ?? 4096,
    messages,
    stream: Boolean(req.stream),
  };

  const reqExtras = req as OpenAI.Chat.ChatCompletionCreateParams & { top_k?: number };
  if (req.temperature !== undefined && req.temperature !== null) out.temperature = req.temperature;
  if (req.top_p !== undefined && req.top_p !== null) out.top_p = req.top_p;
  if (reqExtras.top_k !== undefined && reqExtras.top_k !== null) out.top_k = reqExtras.top_k;
  if (req.user) out.metadata = { user_id: req.user };
  if (req.stop) {
    out.stop_sequences = Array.isArray(req.stop) ? req.stop : [req.stop];
  }

  mapReasoningEffort(req, out);
  mapResponseFormat(req, systemParts, out);
  mapTools(req, out);
  mapToolChoice(req, out);
  mapParallelToolCalls(req, out);

  if (systemParts.length > 0) out.system = systemParts.join("\n\n");

  return out;
}

/**
 * Map OpenAI `reasoning_effort` onto Anthropic `output_config.effort`
 * (with `minimal` folded to `low` and `none` ignored).
 */
export function mapReasoningEffort(
  req: OpenAI.Chat.ChatCompletionCreateParams,
  out: Anthropic.MessageCreateParams
): void {
  if (req.reasoning_effort && req.reasoning_effort !== "none") {
    const effort: "low" | "medium" | "high" | "xhigh" | "max" =
      req.reasoning_effort === "minimal" ? "low" : req.reasoning_effort;
    out.output_config = {
      ...(out.output_config ?? {}),
      effort,
    };
  }
}

/**
 * Map OpenAI `response_format` onto Anthropic `output_config.format` json_schema,
 * or inject a JSON-only instruction into the system parts for `json_object`.
 */
export function mapResponseFormat(
  req: OpenAI.Chat.ChatCompletionCreateParams,
  systemParts: string[],
  out: Anthropic.MessageCreateParams
): void {
  if (req.response_format && typeof req.response_format === "object") {
    const responseFormat: ResponseFormat = req.response_format;
    if (
      responseFormat.type === "json_schema" &&
      "json_schema" in responseFormat &&
      responseFormat.json_schema?.schema
    ) {
      out.output_config = {
        ...(out.output_config ?? {}),
        format: {
          type: "json_schema",
          schema: responseFormat.json_schema.schema as Record<string, unknown>,
        },
      };
    } else if (responseFormat.type === "json_object") {
      systemParts.push("Respond with valid JSON only.");
    }
  }
}

/**
 * Map OpenAI tools onto Anthropic `tools` (function tools only, with a default
 * object schema when parameters are absent).
 */
export function mapTools(
  req: OpenAI.Chat.ChatCompletionCreateParams,
  out: Anthropic.MessageCreateParams
): void {
  if (req.tools?.length) {
    out.tools = req.tools
      .filter(
        (t): t is OpenAI.Chat.ChatCompletionFunctionTool =>
          t.type === "function" && "function" in t
      )
      .map((t) => ({
        name: t.function.name,
        description: t.function.description ?? "",
        input_schema: (t.function.parameters as Anthropic.Tool.InputSchema) ?? {
          type: "object",
          properties: {},
        },
      }));
  }
}

/**
 * Map OpenAI `tool_choice` onto the Anthropic tool_choice object.
 */
export function mapToolChoice(
  req: OpenAI.Chat.ChatCompletionCreateParams,
  out: Anthropic.MessageCreateParams
): void {
  if (req.tool_choice) {
    if (req.tool_choice === "auto") out.tool_choice = { type: "auto" };
    else if (req.tool_choice === "required") out.tool_choice = { type: "any" };
    else if (req.tool_choice === "none") out.tool_choice = { type: "none" };
    else if (typeof req.tool_choice === "object" && req.tool_choice.type === "function") {
      out.tool_choice = { type: "tool", name: req.tool_choice.function.name };
    }
  }
}

/**
 * When parallel tool calls are disabled, fold that into the Anthropic
 * tool_choice (adding `disable_parallel_tool_use` or falling back to auto).
 */
export function mapParallelToolCalls(
  req: OpenAI.Chat.ChatCompletionCreateParams,
  out: Anthropic.MessageCreateParams
): void {
  if (req.parallel_tool_calls === false && out.tools?.length) {
    if (!out.tool_choice) {
      out.tool_choice = { type: "auto", disable_parallel_tool_use: true };
    } else if (out.tool_choice.type !== "none") {
      out.tool_choice = { ...out.tool_choice, disable_parallel_tool_use: true };
    }
  }
}