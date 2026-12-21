import type Anthropic from "@anthropic-ai/sdk";
import type OpenAI from "openai";

function contentPartsToAnthropic(
  content: string | OpenAI.Chat.ChatCompletionContentPart[] | null | undefined
): string | Anthropic.ContentBlockParam[] {
  if (!content) return "";
  if (typeof content === "string") return content;

  const blocks: Anthropic.ContentBlockParam[] = [];
  for (const part of content) {
    if (part.type === "text") {
      blocks.push({ type: "text", text: part.text });
    } else if (part.type === "image_url") {
      const url = part.image_url.url;
      const match = /^data:([^;]+);base64,(.+)$/.exec(url);
      if (match) {
        blocks.push({
          type: "image",
          source: {
            type: "base64",
            media_type: match[1] as "image/jpeg" | "image/png" | "image/gif" | "image/webp",
            data: match[2],
          },
        });
      } else {
        blocks.push({
          type: "image",
          source: { type: "url", url },
        });
      }
    } else if (part.type === "file") {
      const fileData = part.file?.file_data;
      const match = fileData ? /^data:([^;]+);base64,(.+)$/.exec(fileData) : null;
      if (match && match[1] === "application/pdf") {
        blocks.push({
          type: "document",
          source: {
            type: "base64",
            media_type: "application/pdf",
            data: match[2],
          },
        });
      } else if (fileData) {
        blocks.push({
          type: "text",
          text: `[File: ${part.file?.filename || "attachment"}]`,
        });
      }
    }
  }
  return blocks;
}

/**
 * Convert an OpenAI Chat Completions request into an Anthropic Messages API request.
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
      messages.push({
        role: "user",
        content: [
          {
            type: "tool_result",
            tool_use_id: msg.tool_call_id,
            content: text,
          },
        ],
      });
      continue;
    }

    if (msg.role === "assistant") {
      const blocks: Anthropic.ContentBlockParam[] = [];
      if (typeof msg.content === "string" && msg.content) {
        blocks.push({ type: "text", text: msg.content });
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
      messages.push({
        role: "assistant",
        content: blocks.length ? blocks : "",
      });
      continue;
    }

    if (msg.role === "user") {
      messages.push({
        role: "user",
        content: contentPartsToAnthropic(msg.content),
      });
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
  if (systemParts.length > 0) out.system = systemParts.join("\n\n");
  if (req.temperature !== undefined && req.temperature !== null) out.temperature = req.temperature;
  if (req.top_p !== undefined && req.top_p !== null) out.top_p = req.top_p;
  if (reqExtras.top_k !== undefined && reqExtras.top_k !== null) out.top_k = reqExtras.top_k;
  if (req.stop) {
    out.stop_sequences = Array.isArray(req.stop) ? req.stop : [req.stop];
  }

  if (req.reasoning_effort && req.reasoning_effort !== "none") {
    const effort =
      req.reasoning_effort === "minimal" ? "low" : req.reasoning_effort;
    out.output_config = {
      ...(out.output_config ?? {}),
      effort,
    };
  }

  if (
    req.response_format &&
    typeof req.response_format === "object" &&
    req.response_format.type === "json_schema" &&
    "json_schema" in req.response_format &&
    req.response_format.json_schema?.schema
  ) {
    out.output_config = {
      ...(out.output_config ?? {}),
      format: {
        type: "json_schema",
        schema: req.response_format.json_schema.schema as Record<string, unknown>,
      },
    };
  }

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

  if (req.tool_choice) {
    if (req.tool_choice === "auto") out.tool_choice = { type: "auto" };
    else if (req.tool_choice === "required") out.tool_choice = { type: "any" };
    else if (req.tool_choice === "none") out.tool_choice = { type: "none" };
    else if (typeof req.tool_choice === "object" && req.tool_choice.type === "function") {
      out.tool_choice = { type: "tool", name: req.tool_choice.function.name };
    }
  }

  return out;
}

function mapAnthropicStopReason(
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

/**
 * Convert an Anthropic Message response into an OpenAI ChatCompletion response.
 */
export function anthropicResponseToOpenAI(
  msg: Anthropic.Message,
  requestedModel: string
): OpenAI.Chat.ChatCompletion {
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

  const message: OpenAI.Chat.ChatCompletionMessage = {
    role: "assistant",
    content: textParts.length > 0 ? textParts.join("") : null,
    refusal: null,
  };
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

/**
 * Stream an Anthropic MessageStreamEvent iterable as OpenAI ChatCompletionChunk objects.
 */
export async function streamAnthropicToOpenAISSE(
  events: AsyncIterable<Anthropic.RawMessageStreamEvent>,
  requestedModel: string,
  writeChunk: (chunk: OpenAI.Chat.ChatCompletionChunk | "[DONE]") => void
): Promise<void> {
  let id = `chatcmpl_${crypto.randomUUID().replace(/-/g, "").slice(0, 24)}`;
  const created = Math.floor(Date.now() / 1000);
  let model = requestedModel;
  let toolIndex = -1;
  let inputTokens = 0;
  let outputTokens = 0;

  for await (const event of events) {
    if (event.type === "message_start") {
      id = event.message.id || id;
      model = requestedModel || event.message.model;
      inputTokens = event.message.usage?.input_tokens ?? 0;
      writeChunk({
        id,
        object: "chat.completion.chunk",
        created,
        model,
        choices: [
          {
            index: 0,
            delta: { role: "assistant", content: "" },
            logprobs: null,
            finish_reason: null,
          },
        ],
      });
    } else if (event.type === "content_block_start") {
      if (event.content_block.type === "tool_use") {
        toolIndex += 1;
        writeChunk({
          id,
          object: "chat.completion.chunk",
          created,
          model,
          choices: [
            {
              index: 0,
              delta: {
                tool_calls: [
                  {
                    index: toolIndex,
                    id: event.content_block.id,
                    type: "function",
                    function: {
                      name: event.content_block.name,
                      arguments: "",
                    },
                  },
                ],
              },
              logprobs: null,
              finish_reason: null,
            },
          ],
        });
      }
    } else if (event.type === "content_block_delta") {
      if (event.delta.type === "text_delta") {
        writeChunk({
          id,
          object: "chat.completion.chunk",
          created,
          model,
          choices: [
            {
              index: 0,
              delta: { content: event.delta.text },
              logprobs: null,
              finish_reason: null,
            },
          ],
        });
      } else if (event.delta.type === "input_json_delta") {
        writeChunk({
          id,
          object: "chat.completion.chunk",
          created,
          model,
          choices: [
            {
              index: 0,
              delta: {
                tool_calls: [
                  {
                    index: Math.max(toolIndex, 0),
                    function: { arguments: event.delta.partial_json },
                  },
                ],
              },
              logprobs: null,
              finish_reason: null,
            },
          ],
        });
      }
    } else if (event.type === "message_delta") {
      outputTokens = event.usage?.output_tokens ?? outputTokens;
      writeChunk({
        id,
        object: "chat.completion.chunk",
        created,
        model,
        choices: [
          {
            index: 0,
            delta: {},
            logprobs: null,
            finish_reason: mapAnthropicStopReason(event.delta.stop_reason),
          },
        ],
        usage: {
          prompt_tokens: inputTokens,
          completion_tokens: outputTokens,
          total_tokens: inputTokens + outputTokens,
        },
      });
    }
  }

  writeChunk("[DONE]");
}
