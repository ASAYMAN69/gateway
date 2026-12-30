import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type OpenAI from "openai";
import {
  anthropicRequestToOpenAI,
  anthropicResponseToOpenAI,
  extractSubProvider,
  loadConfig,
  openAIRequestToAnthropic,
  openAIResponseToAnthropic,
  resolveTarget,
  streamOpenAIToAnthropicSSE,
  withOpenAIProvider,
} from "@gateway/shared";
import { validateAllProviders } from "../../services/providerValidator.js";

describe("translators.request", () => {
  it("converts Anthropic Messages request to OpenAI ChatCompletion request", () => {
    const openaiReq = anthropicRequestToOpenAI(
      {
        model: "kilo-auto/free",
        max_tokens: 100,
        system: "Be brief",
        messages: [
          { role: "user", content: [{ type: "text", text: "Hello" }] },
        ],
        tools: [
          {
            name: "get_weather",
            description: "Fetch weather",
            input_schema: { type: "object", properties: { city: { type: "string" } } },
          },
        ],
        tool_choice: { type: "auto" },
      },
      "kilo-auto/free"
    );

    assert.equal(openaiReq.messages[0]?.role, "system");
    assert.equal(openaiReq.messages[1]?.role, "user");
    assert.equal(openaiReq.tools?.length, 1);
    assert.equal(openaiReq.tool_choice, "auto");
  });

  it("translates top_k, penalties, thinking/output_config, and PDF document blocks", () => {
    const reqWithExtras = {
      model: "kilo-auto/free",
      max_tokens: 512,
      top_k: 40,
      seed: 42,
      frequency_penalty: 0.2,
      thinking: { type: "enabled" as const, budget_tokens: 4096 },
      output_config: {
        format: {
          type: "json_schema" as const,
          schema: { type: "object", properties: { ok: { type: "boolean" } } },
        },
      },
      messages: [
        {
          role: "user" as const,
          content: [
            {
              type: "document" as const,
              source: {
                type: "base64" as const,
                media_type: "application/pdf" as const,
                data: "JVBERi0xLjQ=",
              },
            },
            { type: "text" as const, text: "Summarize" },
          ],
        },
      ],
    };

    const openaiReq = anthropicRequestToOpenAI(reqWithExtras, "kilo-auto/free") as unknown as Record<
      string,
      unknown
    >;
    assert.equal(openaiReq.top_k, 40);
    assert.equal(openaiReq.seed, 42);
    assert.equal(openaiReq.frequency_penalty, 0.2);
    assert.equal(openaiReq.reasoning_effort, "medium");
    assert.deepEqual((openaiReq.response_format as { type: string }).type, "json_schema");
    const userContent = (openaiReq.messages as Array<{ content: Array<{ type: string }> }>)[0]
      ?.content;
    assert.equal(userContent[0]?.type, "file");
    assert.equal(userContent[1]?.type, "text");

    const anthropicBack = openAIRequestToAnthropic(
      {
        model: "claude-sonnet-4",
        reasoning_effort: "high",
        response_format: {
          type: "json_schema",
          json_schema: { name: "test", schema: { type: "object" } },
        },
        messages: [{ role: "user", content: "hi" }],
      },
      "claude-sonnet-4"
    );
    assert.equal(anthropicBack.output_config?.effort, "high");
    assert.equal(anthropicBack.output_config?.format?.type, "json_schema");
  });

  it("converts OpenAI ChatCompletion response to Anthropic Message", () => {
    const completion = {
      id: "chatcmpl-123",
      object: "chat.completion",
      created: 1700000000,
      model: "kilo-auto/free",
      choices: [
        {
          index: 0,
          finish_reason: "stop",
          logprobs: null,
          message: {
            role: "assistant",
            content: "Hello back!",
            refusal: null,
          },
        },
      ],
      usage: { prompt_tokens: 10, completion_tokens: 3, total_tokens: 13 },
    } as unknown as OpenAI.Chat.ChatCompletion;

    const msg = openAIResponseToAnthropic(completion, "kilo-auto/free");
    assert.equal(msg.type, "message");
    assert.equal(msg.role, "assistant");
    assert.equal(msg.stop_reason, "end_turn");
    assert.equal(msg.usage.input_tokens, 10);
    assert.equal(msg.usage.output_tokens, 3);
    assert.deepEqual(msg.content[0], { type: "text", text: "Hello back!", citations: null });
  });

  it("converts OpenAI request and Anthropic response symmetrically", () => {
    const anthropicReq = openAIRequestToAnthropic(
      {
        model: "claude-sonnet-4",
        messages: [
          { role: "system", content: "Sys" },
          { role: "user", content: "Hi" },
        ],
      },
      "claude-sonnet-4"
    );
    assert.equal(anthropicReq.system, "Sys");
    assert.equal(anthropicReq.messages.length, 1);

    const openaiRes = anthropicResponseToOpenAI(
      {
        id: "msg_1",
        type: "message",
        role: "assistant",
        model: "claude-sonnet-4",
        container: null,
        diagnostics: null,
        stop_details: null,
        content: [{ type: "text", text: "Hi there", citations: null }],
        stop_reason: "end_turn",
        stop_sequence: null,
        usage: {
          input_tokens: 5,
          output_tokens: 2,
          cache_creation: null,
          cache_creation_input_tokens: 0,
          cache_read_input_tokens: 0,
          inference_geo: null,
          output_tokens_details: null,
          server_tool_use: null,
          service_tier: "standard",
          speed: null,
        },
      },
      "claude-sonnet-4"
    );
    assert.equal(openaiRes.choices[0]?.message.content, "Hi there");
    assert.equal(openaiRes.usage?.total_tokens, 7);
  });

  it("fixes parallel tool_result coalescing, interleaved SSE tool calls, sub-provider edge cases, and key preservation", async () => {
    // 1. Consecutive tool messages coalesce into one user turn (no consecutive user messages)
    const anth = openAIRequestToAnthropic(
      {
        model: "claude-sonnet-4",
        messages: [
          { role: "user", content: "Check weather" },
          {
            role: "assistant",
            content: null,
            tool_calls: [
              { id: "c1", type: "function", function: { name: "w", arguments: "{\"c\":\"NYC\"}" } },
              { id: "c2", type: "function", function: { name: "w", arguments: "{\"c\":\"LA\"}" } },
            ],
          },
          { role: "tool", tool_call_id: "c1", content: "70F" },
          { role: "tool", tool_call_id: "c2", content: "80F" },
          { role: "user", content: "Compare" },
        ],
      },
      "claude-sonnet-4"
    );
    assert.equal(anth.messages.length, 3);
    assert.equal(anth.messages[2]?.role, "user");
    assert.ok(Array.isArray(anth.messages[2]?.content));
    assert.equal((anth.messages[2]?.content as unknown[]).length, 3);

    // 2. Interleaved tool_call deltas don't stop block 0 prematurely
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

    // 3. extractSubProvider edge cases
    assert.equal(extractSubProvider("gemini", "models/gemini-2.5-flash"), null);
    assert.equal(extractSubProvider("openai", "gpt-4o", "openai-internal"), null);

    // 4. Case-insensitive DEFAULT_PROVIDER & preserved original apiKey on anonymous fallback
    const cfg = loadConfig({
      DEFAULT_PROVIDER: " KILO ",
      KILO_API_KEY: "orig-secret",
      KILO_ANONYMOUS_FALLBACK: "true",
      OPENROUTER_API_KEY: "sk-or-test",
    });
    assert.equal(cfg.defaultProvider, "kilo");
    assert.equal(resolveTarget(cfg, "openrouter/free").provider.id, "kilo");

    await validateAllProviders(cfg, {
      probe: async (p, cred) =>
        p.id === "kilo" && cred === "anonymous"
          ? { reachable: true, authenticated: true, reason: "anon ok" }
          : { reachable: true, authenticated: false, reason: "401" },
    });
    assert.equal(cfg.providers.kilo.apiKey, "orig-secret");

    // 5. withOpenAIProvider retries transient errors and preserves the API key
    let attempts = 0;
    const retryResult = await withOpenAIProvider(
      cfg.providers.kilo,
      async () => {
        attempts += 1;
        if (attempts < 2) {
          throw Object.assign(new Error("Rate limited"), { status: 429 });
        }
        return "recovered";
      },
      { maxRetries: 2 }
    );
    assert.equal(retryResult, "recovered");
    assert.equal(attempts, 2);
  });
});

