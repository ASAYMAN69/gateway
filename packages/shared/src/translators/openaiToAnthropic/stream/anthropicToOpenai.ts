import type Anthropic from "@anthropic-ai/sdk";
import type OpenAI from "openai";
import { mapAnthropicStopReason } from "../responses/stopReasons.js";

type Chunk = OpenAI.Chat.ChatCompletionChunk;

/**
 * Stateful helpers translating Anthropic stream events into OpenAI chat chunks.
 * Tracks the response id, model, output token count, and the tool_call index.
 */
export class OpenAITranslator {
  private id = `chatcmpl_${crypto.randomUUID().replace(/-/g, "").slice(0, 24)}`;
  private readonly created = Math.floor(Date.now() / 1000);
  private model = "";
  private toolIndex = -1;
  private inputTokens = 0;
  private outputTokens = 0;

  constructor(
    private readonly requestedModel: string,
    private readonly writeChunk: (chunk: Chunk | "[DONE]") => void
  ) {}

  private chunk(
    choices: Chunk["choices"],
    usage?: Chunk["usage"]
  ): Chunk {
    return {
      id: this.id,
      object: "chat.completion.chunk",
      created: this.created,
      model: this.model || this.requestedModel,
      choices,
      ...(usage ? { usage } : {}),
    };
  }

  handleMessageStart(event: Anthropic.RawMessageStartEvent): void {
    this.id = event.message.id || this.id;
    this.model = this.requestedModel || event.message.model;
    this.inputTokens = event.message.usage?.input_tokens ?? 0;
    this.writeChunk(
      this.chunk([
        {
          index: 0,
          delta: { role: "assistant", content: "" },
          logprobs: null,
          finish_reason: null,
        },
      ])
    );
  }

  handleContentBlockStart(event: Anthropic.RawContentBlockStartEvent): void {
    if (event.content_block.type === "tool_use") {
      this.toolIndex += 1;
      this.writeChunk(
        this.chunk([
          {
            index: 0,
            delta: {
              tool_calls: [
                {
                  index: this.toolIndex,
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
        ])
      );
    }
  }

  handleContentBlockDelta(event: Anthropic.RawContentBlockDeltaEvent): void {
    if (event.delta.type === "text_delta") {
      this.writeChunk(
        this.chunk([
          {
            index: 0,
            delta: { content: event.delta.text },
            logprobs: null,
            finish_reason: null,
          },
        ])
      );
    } else if (event.delta.type === "thinking_delta") {
      const deltaWithReasoning = {
        reasoning: event.delta.thinking,
        reasoning_content: event.delta.thinking,
      } as OpenAI.Chat.ChatCompletionChunk.Choice.Delta;
      this.writeChunk(
        this.chunk([
          {
            index: 0,
            delta: deltaWithReasoning,
            logprobs: null,
            finish_reason: null,
          },
        ])
      );
    } else if (event.delta.type === "input_json_delta") {
      this.writeChunk(
        this.chunk([
          {
            index: 0,
            delta: {
              tool_calls: [
                {
                  index: Math.max(this.toolIndex, 0),
                  function: { arguments: event.delta.partial_json },
                },
              ],
            },
            logprobs: null,
            finish_reason: null,
          },
        ])
      );
    }
  }

  handleMessageDelta(event: Anthropic.RawMessageDeltaEvent): void {
    this.outputTokens = event.usage?.output_tokens ?? this.outputTokens;
    this.writeChunk(
      this.chunk(
        [
          {
            index: 0,
            delta: {},
            logprobs: null,
            finish_reason: mapAnthropicStopReason(event.delta.stop_reason),
          },
        ],
        {
          prompt_tokens: this.inputTokens,
          completion_tokens: this.outputTokens,
          total_tokens: this.inputTokens + this.outputTokens,
        }
      )
    );
  }

  finish(): void {
    this.writeChunk("[DONE]");
  }
}

/**
 * Stream an Anthropic MessageStreamEvent iterable as OpenAI ChatCompletionChunk objects.
 */
export async function streamAnthropicToOpenAISSE(
  events: AsyncIterable<Anthropic.RawMessageStreamEvent>,
  requestedModel: string,
  writeChunk: (chunk: Chunk | "[DONE]") => void
): Promise<void> {
  const translator = new OpenAITranslator(requestedModel, writeChunk);
  for await (const event of events) {
    switch (event.type) {
      case "message_start":
        translator.handleMessageStart(event);
        break;
      case "content_block_start":
        translator.handleContentBlockStart(event);
        break;
      case "content_block_delta":
        translator.handleContentBlockDelta(event);
        break;
      case "message_delta":
        translator.handleMessageDelta(event);
        break;
      default:
        break;
    }
  }
  translator.finish();
}