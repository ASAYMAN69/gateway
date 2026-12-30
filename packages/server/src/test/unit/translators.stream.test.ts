import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import type OpenAI from "openai";
import {
  anthropicRequestToOpenAI,
  openAIRequestToAnthropic,
  streamOpenAIToAnthropicSSE,
} from "@gateway/shared";
import { startMockUpstream, type MockUpstream } from "../support/mockUpstream.js";

let mock: MockUpstream;

describe("translators.stream", () => {
  it("translates OpenAI stream chunks into Anthropic SSE events", async () => {
    async function* fakeChunks(): AsyncIterable<OpenAI.Chat.ChatCompletionChunk> {
      yield {
        id: "c1",
        object: "chat.completion.chunk",
        created: 1,
        model: "kilo-auto/free",
        choices: [{ index: 0, delta: { role: "assistant", content: "Hi" }, finish_reason: null, logprobs: null }],
      };
      yield {
        id: "c1",
        object: "chat.completion.chunk",
        created: 1,
        model: "kilo-auto/free",
        choices: [{ index: 0, delta: {}, finish_reason: "stop", logprobs: null }],
        usage: { prompt_tokens: 4, completion_tokens: 1, total_tokens: 5 },
      };
    }

    const events: Array<{ event: string; data: unknown }> = [];
    await streamOpenAIToAnthropicSSE(fakeChunks(), "kilo-auto/free", (event, data) => {
      events.push({ event, data });
    });

    assert.deepEqual(
      events.map((e) => e.event),
      [
        "message_start",
        "ping",
        "content_block_start",
        "content_block_delta",
        "content_block_stop",
        "message_delta",
        "message_stop",
      ]
    );
  });

  it("keeps interleaved tool_call blocks open until all deltas finish", async () => {
    async function* interleavedChunks(): AsyncIterable<OpenAI.Chat.ChatCompletionChunk> {
      yield {
        id: "c1",
        object: "chat.completion.chunk",
        created: 1,
        model: "kilo-auto/free",
        choices: [
          {
            index: 0,
            delta: {
              tool_calls: [{ index: 0, id: "t0", type: "function", function: { name: "fn0", arguments: "{\"a\":" } }],
            },
            finish_reason: null,
            logprobs: null,
          },
        ],
      };
      yield {
        id: "c1",
        object: "chat.completion.chunk",
        created: 1,
        model: "kilo-auto/free",
        choices: [
          {
            index: 0,
            delta: {
              tool_calls: [{ index: 1, id: "t1", type: "function", function: { name: "fn1", arguments: "{\"b\":" } }],
            },
            finish_reason: null,
            logprobs: null,
          },
        ],
      };
      yield {
        id: "c1",
        object: "chat.completion.chunk",
        created: 1,
        model: "kilo-auto/free",
        choices: [
          {
            index: 0,
            delta: { tool_calls: [{ index: 0, function: { arguments: "1}" } }] },
            finish_reason: null,
            logprobs: null,
          },
        ],
      };
      yield {
        id: "c1",
        object: "chat.completion.chunk",
        created: 1,
        model: "kilo-auto/free",
        choices: [
          {
            index: 0,
            delta: { tool_calls: [{ index: 1, function: { arguments: "2}" } }] },
            finish_reason: "tool_calls",
            logprobs: null,
          },
        ],
      };
    }

    const sseEvents: Array<{ event: string; data: Record<string, unknown> }> = [];
    await streamOpenAIToAnthropicSSE(interleavedChunks(), "kilo-auto/free", (event, data) => {
      sseEvents.push({ event, data: data as Record<string, unknown> });
    });
    const firstStopPos = sseEvents.findIndex((e) => e.event === "content_block_stop");
    const lastDeltaPos = sseEvents.map((e) => e.event).lastIndexOf("content_block_delta");
    assert.ok(firstStopPos > lastDeltaPos, "Tool blocks must not stop before interleaved deltas finish");
  });

  before(async () => {
    mock = await startMockUpstream();
  });

  after(async () => {
    await mock.stop();
  });

  it("maps an Anthropic-style request (stop sequences) to OpenAI stop sequences", () => {
    const anthReq = {
      model: "kilo-auto/free",
      max_tokens: 128,
      system: "Speak Anthropic",
      stop_sequences: ["DONE"],
      messages: [{ role: "user" as const, content: [{ type: "text" as const, text: "hi" }] }],
    };
    const openaiReq = anthropicRequestToOpenAI(anthReq, "kilo-auto/free");
    assert.equal(openaiReq.stop?.[0], "DONE");
    assert.equal(openaiReq.messages?.[0]?.role, "system");
    assert.equal(openaiReq.max_tokens, 128);
    assert.equal(mock.received.length, 0);
  });
});