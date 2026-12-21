import type Anthropic from "@anthropic-ai/sdk";
import type OpenAI from "openai";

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

function extractToolResultContent(
  content: string | Anthropic.ContentBlockParam[] | undefined,
  isError?: boolean
): string {
  let text = "";
  if (typeof content === "string") {
    text = content;
  } else if (Array.isArray(content)) {
    text = content
      .map((block) => {
        if (block.type === "text") return block.text;
        if (block.type === "image") {
          if (block.source.type === "url") {
            return `[Image: ${block.source.url}]`;
          }
          if (block.source.type === "base64") {
            return `[Image: ${block.source.media_type} omitted]`;
          }
          return "[Image omitted]";
        }
        return JSON.stringify(block);
      })
      .join("\n");
  }
  return isError ? `[Tool Error]\n${text}` : text;
}

/**
 * Convert an Anthropic Messages API request into an OpenAI Chat Completions request.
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
        const parts: OpenAI.Chat.ChatCompletionContentPart[] = [];
        for (const block of remaining) {
          if (block.type === "text") {
            parts.push({ type: "text", text: block.text });
          } else if (block.type === "image") {
            if (block.source.type === "base64") {
              parts.push({
                type: "image_url",
                image_url: {
                  url: `data:${block.source.media_type};base64,${block.source.data}`,
                },
              });
            } else if (block.source.type === "url") {
              parts.push({
                type: "image_url",
                image_url: { url: block.source.url },
              });
            }
          } else if (block.type === "document") {
            const docSource = block.source as {
              type: string;
              media_type?: string;
              data?: string;
              url?: string;
            };
            if (docSource.type === "base64" && docSource.data) {
              const mediaType = docSource.media_type || "application/pdf";
              parts.push({
                type: "file",
                file: {
                  filename: "document.pdf",
                  file_data: `data:${mediaType};base64,${docSource.data}`,
                },
              });
            } else if (docSource.type === "text" && docSource.data) {
              parts.push({ type: "text", text: docSource.data });
            } else if (docSource.type === "url" && docSource.url) {
              parts.push({ type: "text", text: `[Document URL: ${docSource.url}]` });
            }
          }
        }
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

  const reqExtras = req as Anthropic.MessageCreateParams & {
    temperature?: number;
    top_p?: number;
    top_k?: number;
    seed?: number;
    frequency_penalty?: number;
    presence_penalty?: number;
    response_format?: OpenAI.Chat.ChatCompletionCreateParams["response_format"];
  };
  if (reqExtras.temperature !== undefined) openaiReq.temperature = reqExtras.temperature;
  if (reqExtras.top_p !== undefined) openaiReq.top_p = reqExtras.top_p;
  if (reqExtras.seed !== undefined) openaiReq.seed = reqExtras.seed;
  if (reqExtras.frequency_penalty !== undefined) {
    openaiReq.frequency_penalty = reqExtras.frequency_penalty;
  }
  if (reqExtras.presence_penalty !== undefined) {
    openaiReq.presence_penalty = reqExtras.presence_penalty;
  }
  if (reqExtras.response_format !== undefined) {
    openaiReq.response_format = reqExtras.response_format;
  }
  if (reqExtras.top_k !== undefined) {
    (openaiReq as unknown as Record<string, unknown>).top_k = reqExtras.top_k;
  }
  if (req.metadata?.user_id) {
    openaiReq.user = req.metadata.user_id;
  }
  if (req.stop_sequences?.length) openaiReq.stop = req.stop_sequences;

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

  if (req.output_config?.format?.type === "json_schema" && !openaiReq.response_format) {
    openaiReq.response_format = {
      type: "json_schema",
      json_schema: {
        name: "structured_output",
        schema: req.output_config.format.schema,
      },
    };
  }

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

  if (req.tool_choice) {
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

    if ("disable_parallel_tool_use" in req.tool_choice && req.tool_choice.disable_parallel_tool_use) {
      openaiReq.parallel_tool_calls = false;
    }
  }

  return openaiReq;
}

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

/**
 * Convert a non-streaming OpenAI ChatCompletion into an Anthropic Message response.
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

/**
 * Stream an OpenAI ChatCompletionChunk iterable as Anthropic SSE events.
 * Supports interleaved parallel tool_call deltas without prematurely closing blocks.
 */
export async function streamOpenAIToAnthropicSSE(
  chunks: AsyncIterable<OpenAI.Chat.ChatCompletionChunk>,
  requestedModel: string,
  writeEvent: (event: string, data: unknown) => void
): Promise<void> {
  const messageId = `msg_${crypto.randomUUID().replace(/-/g, "").slice(0, 24)}`;
  let started = false;
  let nextBlockIndex = 0;
  let activeScalarBlock: { index: number; type: "thinking" | "text" } | null = null;
  const openToolBlocks = new Map<number, number>();

  let inputTokens = 0;
  let outputTokens = 0;
  let stopReason: Anthropic.StopReason = "end_turn";

  const ensureMessageStart = (modelName?: string) => {
    if (started) return;
    started = true;
    writeEvent("message_start", {
      type: "message_start",
      message: {
        id: messageId,
        type: "message",
        role: "assistant",
        model: requestedModel || modelName || "unknown",
        content: [],
        stop_reason: null,
        stop_sequence: null,
        usage: {
          input_tokens: inputTokens,
          output_tokens: 0,
        },
      },
    });
    writeEvent("ping", { type: "ping" });
  };

  const closeScalarBlock = () => {
    if (activeScalarBlock !== null) {
      writeEvent("content_block_stop", {
        type: "content_block_stop",
        index: activeScalarBlock.index,
      });
      activeScalarBlock = null;
    }
  };

  const closeAllToolBlocks = () => {
    if (openToolBlocks.size === 0) return;
    for (const blockIdx of openToolBlocks.values()) {
      writeEvent("content_block_stop", {
        type: "content_block_stop",
        index: blockIdx,
      });
    }
    openToolBlocks.clear();
  };

  for await (const chunk of chunks) {
    ensureMessageStart(chunk.model);

    if (chunk.usage) {
      inputTokens = chunk.usage.prompt_tokens ?? inputTokens;
      outputTokens = chunk.usage.completion_tokens ?? outputTokens;
    }

    const choice = chunk.choices?.[0];
    if (!choice) continue;

    const delta = choice.delta as
      | (OpenAI.Chat.ChatCompletionChunk.Choice.Delta & {
          reasoning?: string | null;
          reasoning_content?: string | null;
        })
      | undefined;

    const reasoningDelta = delta?.reasoning ?? delta?.reasoning_content;

    if (reasoningDelta) {
      closeAllToolBlocks();
      if (activeScalarBlock?.type !== "thinking") {
        closeScalarBlock();
        const idx = nextBlockIndex++;
        activeScalarBlock = { index: idx, type: "thinking" };
        writeEvent("content_block_start", {
          type: "content_block_start",
          index: idx,
          content_block: { type: "thinking", thinking: "" },
        });
      }
      writeEvent("content_block_delta", {
        type: "content_block_delta",
        index: activeScalarBlock.index,
        delta: { type: "thinking_delta", thinking: reasoningDelta },
      });
    }

    if (delta?.content) {
      closeAllToolBlocks();
      if (activeScalarBlock?.type !== "text") {
        closeScalarBlock();
        const idx = nextBlockIndex++;
        activeScalarBlock = { index: idx, type: "text" };
        writeEvent("content_block_start", {
          type: "content_block_start",
          index: idx,
          content_block: { type: "text", text: "" },
        });
      }
      writeEvent("content_block_delta", {
        type: "content_block_delta",
        index: activeScalarBlock.index,
        delta: { type: "text_delta", text: delta.content },
      });
    }

    if (delta?.tool_calls?.length) {
      closeScalarBlock();
      for (const tc of delta.tool_calls) {
        const tcIdx = tc.index ?? 0;
        let mappedIndex = openToolBlocks.get(tcIdx);
        if (mappedIndex === undefined) {
          mappedIndex = nextBlockIndex++;
          openToolBlocks.set(tcIdx, mappedIndex);
          writeEvent("content_block_start", {
            type: "content_block_start",
            index: mappedIndex,
            content_block: {
              type: "tool_use",
              id: tc.id || `toolu_${crypto.randomUUID().replace(/-/g, "").slice(0, 20)}`,
              name: tc.function?.name || "unknown",
              input: {},
            },
          });
        }
        if (tc.function?.arguments) {
          writeEvent("content_block_delta", {
            type: "content_block_delta",
            index: mappedIndex,
            delta: {
              type: "input_json_delta",
              partial_json: tc.function.arguments,
            },
          });
        }
      }
    }

    if (choice.finish_reason) {
      stopReason = mapFinishReasonToAnthropic(choice.finish_reason);
    }
  }

  ensureMessageStart();
  closeScalarBlock();
  closeAllToolBlocks();

  writeEvent("message_delta", {
    type: "message_delta",
    delta: {
      stop_reason: stopReason,
      stop_sequence: null,
    },
    usage: {
      input_tokens: inputTokens,
      output_tokens: outputTokens,
    },
  });

  writeEvent("message_stop", { type: "message_stop" });
}
