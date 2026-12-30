import type Anthropic from "@anthropic-ai/sdk";
import type OpenAI from "openai";
import { mapFinishReasonToAnthropic } from "../../finishReasons.js";

interface ScalarBlock {
  index: number;
  type: "thinking" | "text";
}

/**
 * Stateful helpers translating OpenAI chat chunks into Anthropic SSE events.
 * Tracks the active text/thinking scalar block, open tool blocks keyed by their
 * OpenAI index, and the running token/stop counters.
 */
export class AnthropicStreamTranslator {
  private started = false;
  private nextBlockIndex = 0;
  private activeScalarBlock: ScalarBlock | null = null;
  private readonly openToolBlocks = new Map<number, number>();
  private inputTokens = 0;
  private outputTokens = 0;
  private stopReason: Anthropic.StopReason = "end_turn";

  constructor(
    private readonly messageId: string,
    private readonly requestedModel: string,
    private readonly writeEvent: (event: string, data: unknown) => void
  ) {}

  private ensureMessageStart(modelName?: string): void {
    if (this.started) return;
    this.started = true;
    this.writeEvent("message_start", {
      type: "message_start",
      message: {
        id: this.messageId,
        type: "message",
        role: "assistant",
        model: this.requestedModel || modelName || "unknown",
        content: [],
        stop_reason: null,
        stop_sequence: null,
        usage: {
          input_tokens: this.inputTokens,
          output_tokens: 0,
        },
      },
    });
    this.writeEvent("ping", { type: "ping" });
  }

  private closeScalarBlock(): void {
    if (this.activeScalarBlock !== null) {
      this.writeEvent("content_block_stop", {
        type: "content_block_stop",
        index: this.activeScalarBlock.index,
      });
      this.activeScalarBlock = null;
    }
  }

  private closeAllToolBlocks(): void {
    if (this.openToolBlocks.size === 0) return;
    for (const blockIdx of this.openToolBlocks.values()) {
      this.writeEvent("content_block_stop", {
        type: "content_block_stop",
        index: blockIdx,
      });
    }
    this.openToolBlocks.clear();
  }

  private openToolBlock(toolIndex: number, tc: OpenAI.Chat.ChatCompletionChunk.Choice.Delta.ToolCall): number {
    const existing = this.openToolBlocks.get(toolIndex);
    if (existing !== undefined) return existing;
    const mappedIndex = this.nextBlockIndex++;
    this.openToolBlocks.set(toolIndex, mappedIndex);
    this.writeEvent("content_block_start", {
      type: "content_block_start",
      index: mappedIndex,
      content_block: {
        type: "tool_use",
        id: tc.id || `toolu_${crypto.randomUUID().replace(/-/g, "").slice(0, 20)}`,
        name: tc.function?.name || "unknown",
        input: {},
      },
    });
    return mappedIndex;
  }

  private startScalarBlock(type: "thinking" | "text"): number {
    this.closeScalarBlock();
    const idx = this.nextBlockIndex++;
    this.activeScalarBlock = { index: idx, type };
    this.writeEvent("content_block_start", {
      type: "content_block_start",
      index: idx,
      content_block: { type, [type === "thinking" ? "thinking" : "text"]: "" },
    });
    return idx;
  }

  handleChunk(chunk: OpenAI.Chat.ChatCompletionChunk): void {
    this.ensureMessageStart(chunk.model);

    if (chunk.usage) {
      this.inputTokens = chunk.usage.prompt_tokens ?? this.inputTokens;
      this.outputTokens = chunk.usage.completion_tokens ?? this.outputTokens;
    }

    const choice = chunk.choices?.[0];
    if (!choice) return;

    const delta = choice.delta as
      | (OpenAI.Chat.ChatCompletionChunk.Choice.Delta & {
          reasoning?: string | null;
          reasoning_content?: string | null;
        })
      | undefined;

    const reasoningDelta = delta?.reasoning ?? delta?.reasoning_content;

    if (reasoningDelta) {
      this.closeAllToolBlocks();
      if (this.activeScalarBlock?.type !== "thinking") {
        this.startScalarBlock("thinking");
      }
      this.writeEvent("content_block_delta", {
        type: "content_block_delta",
        index: this.activeScalarBlock!.index,
        delta: { type: "thinking_delta", thinking: reasoningDelta },
      });
    }

    if (delta?.content) {
      this.closeAllToolBlocks();
      if (this.activeScalarBlock?.type !== "text") {
        this.startScalarBlock("text");
      }
      this.writeEvent("content_block_delta", {
        type: "content_block_delta",
        index: this.activeScalarBlock!.index,
        delta: { type: "text_delta", text: delta.content },
      });
    }

    if (delta?.tool_calls?.length) {
      this.closeScalarBlock();
      for (const tc of delta.tool_calls) {
        const tcIdx = tc.index ?? 0;
        const mappedIndex = this.openToolBlock(tcIdx, tc);
        if (tc.function?.arguments) {
          this.writeEvent("content_block_delta", {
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
      this.stopReason = mapFinishReasonToAnthropic(choice.finish_reason);
    }
  }

  finish(): void {
    this.ensureMessageStart();
    this.closeScalarBlock();
    this.closeAllToolBlocks();

    this.writeEvent("message_delta", {
      type: "message_delta",
      delta: {
        stop_reason: this.stopReason,
        stop_sequence: null,
      },
      usage: {
        input_tokens: this.inputTokens,
        output_tokens: this.outputTokens,
      },
    });

    this.writeEvent("message_stop", { type: "message_stop" });
  }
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
  const translator = new AnthropicStreamTranslator(messageId, requestedModel, writeEvent);
  for await (const chunk of chunks) {
    translator.handleChunk(chunk);
  }
  translator.finish();
}