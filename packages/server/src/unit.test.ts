import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type OpenAI from "openai";
import {
  anthropicRequestToOpenAI,
  anthropicResponseToOpenAI,
  loadConfig,
  openAIRequestToAnthropic,
  openAIResponseToAnthropic,
  resolveTarget,
  streamOpenAIToAnthropicSSE,
} from "@gateway/shared";
import { createApp } from "./app.js";

describe("gateway config and routing", () => {
  it("resolves default provider and prefix overrides", () => {
    const cfg = loadConfig({
      DEFAULT_PROVIDER: "kilo",
      DEFAULT_MODEL: "kilo-auto/free",
      OPENAI_API_KEY: "sk-test",
    });

    assert.deepEqual(
      { id: resolveTarget(cfg).provider.id, model: resolveTarget(cfg).model },
      { id: "kilo", model: "kilo-auto/free" }
    );

    const prefixed = resolveTarget(cfg, "openai/gpt-4o");
    assert.equal(prefixed.provider.id, "openai");
    assert.equal(prefixed.model, "gpt-4o");

    // Kilo model ID starting with openrouter/ stays on kilo when openrouter key is unset
    const kiloModel = resolveTarget(cfg, "openrouter/free");
    assert.equal(kiloModel.provider.id, "kilo");
    assert.equal(kiloModel.model, "openrouter/free");

    const headerOverride = resolveTarget(cfg, "deepseek-chat", "deepseek");
    assert.equal(headerOverride.provider.id, "deepseek");
    assert.equal(headerOverride.model, "deepseek-chat");
  });
});

describe("protocol translators", () => {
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

  it("converts OpenAI ChatCompletion response to Anthropic Message", () => {
    const completion: OpenAI.Chat.ChatCompletion = {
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
    };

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
});

describe("HTTP endpoints (offline)", () => {
  it("serves /health, enforces optional auth, and counts tokens", async () => {
    const cfg = loadConfig({ GATEWAY_API_KEY: "secret-123" });
    const app = createApp(cfg);
    const server = await new Promise<import("node:http").Server>((resolve) => {
      const s = app.listen(0, "127.0.0.1", () => resolve(s));
    });

    try {
      const addr = server.address();
      assert.ok(addr && typeof addr !== "string");
      const url = `http://127.0.0.1:${addr.port}`;

      const health = await fetch(`${url}/health`);
      assert.equal(health.status, 200);

      const unauth = await fetch(`${url}/v1/messages/count_tokens`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ model: "kilo-auto/free", messages: [{ role: "user", content: "hi" }] }),
      });
      assert.equal(unauth.status, 401);

      const authed = await fetch(`${url}/v1/messages/count_tokens`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-api-key": "secret-123",
          "anthropic-version": "2023-06-01",
        },
        body: JSON.stringify({ model: "kilo-auto/free", messages: [{ role: "user", content: "hello" }] }),
      });
      assert.equal(authed.status, 200);
      const countJson = (await authed.json()) as { input_tokens: number };
      assert.ok(countJson.input_tokens > 0);
    } finally {
      server.close();
    }
  });
});
