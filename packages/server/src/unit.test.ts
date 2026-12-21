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
  type CachedModel,
  type UnifiedModelsCatalog,
} from "@gateway/shared";
import { createApp } from "./app.js";
import { DEFAULT_MODEL_REFRESH_INTERVAL_MS, ModelCache } from "./services/modelCache.js";
import { validateAllProviders } from "./services/providerValidator.js";
import { UsageTracker } from "./services/usageTracker.js";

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
    const app = createApp(cfg, { startModelCache: false });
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

  it("caches all enabled providers on a 30s loop and serves /models without on-flight API calls", async () => {
    const cfg = loadConfig({
      ANTHROPIC_API_KEY: "sk-ant-test",
      OPENAI_API_KEY: "sk-openai-test",
    });

    let fetchCount = 0;
    const cache = new ModelCache(cfg, {
      refreshIntervalMs: 30_000,
      fetcher: async (provider): Promise<CachedModel[]> => {
        fetchCount += 1;
        if (provider.id === "kilo") {
          return [
            {
              provider: "kilo",
              subProvider: extractSubProvider("kilo", "openai/gpt-6.3-astra"),
              id: "openai/gpt-6.3-astra",
              name: "OpenAI: GPT-6.3 Astra",
              fullId: "kilo/openai/gpt-6.3-astra",
              created: 1700000000,
              ownedBy: "openai",
            },
            {
              provider: "kilo",
              subProvider: extractSubProvider("kilo", "anthropic/claude-opus-5.5"),
              id: "anthropic/claude-opus-5.5",
              name: "Anthropic: Claude Opus 5.5",
              fullId: "kilo/anthropic/claude-opus-5.5",
              created: 1700000001,
              ownedBy: "anthropic",
            },
          ];
        }
        if (provider.id === "anthropic") {
          return [
            {
              provider: "anthropic",
              subProvider: extractSubProvider("anthropic", "claude-sonnet-4-20250514"),
              id: "claude-sonnet-4-20250514",
              name: "Claude Sonnet 4",
              fullId: "anthropic/claude-sonnet-4-20250514",
              created: 1700000002,
              ownedBy: "anthropic",
            },
          ];
        }
        if (provider.id === "openai") {
          throw new Error("Simulated upstream failure");
        }
        return [];
      },
    });

    assert.equal(DEFAULT_MODEL_REFRESH_INTERVAL_MS, 30_000);
    await cache.refreshAll();
    const initialFetches = fetchCount;
    assert.equal(initialFetches, 3);

    const app = createApp(cfg, { modelCache: cache, startModelCache: false });
    const server = await new Promise<import("node:http").Server>((resolve) => {
      const s = app.listen(0, "127.0.0.1", () => resolve(s));
    });

    try {
      const addr = server.address();
      assert.ok(addr && typeof addr !== "string");
      const url = `http://127.0.0.1:${addr.port}`;

      // Hit /models multiple times and verify no extra upstream calls occur
      const catalogRes = await fetch(`${url}/models`);
      assert.equal(catalogRes.status, 200);
      const catalog = (await catalogRes.json()) as UnifiedModelsCatalog;
      assert.equal(catalog.refreshIntervalMs, 30_000);
      assert.equal(catalog.total, 3);

      const kiloStatus = catalog.providers.find((p) => p.id === "kilo");
      assert.deepEqual(kiloStatus?.subProviders, ["anthropic", "openai"]);

      const openaiStatus = catalog.providers.find((p) => p.id === "openai");
      assert.equal(openaiStatus?.lastError, "Simulated upstream failure");

      const claudeDirect = catalog.models.find(
        (m) => m.provider === "anthropic" && m.id === "claude-sonnet-4-20250514"
      );
      assert.equal(claudeDirect?.subProvider, null);

      const filteredRes = await fetch(`${url}/v1/models/catalog?provider=kilo&subProvider=anthropic`);
      assert.equal(filteredRes.status, 200);
      const filtered = (await filteredRes.json()) as UnifiedModelsCatalog;
      assert.equal(filtered.total, 1);
      assert.equal(filtered.models[0]?.id, "anthropic/claude-opus-5.5");

      const allOpenAIRes = await fetch(`${url}/v1/models?provider=all`);
      assert.equal(allOpenAIRes.status, 200);
      const allOpenAI = (await allOpenAIRes.json()) as { data: Array<{ id: string }> };
      assert.equal(allOpenAI.data.length, 3);

      // Confirm requests served purely from memory
      assert.equal(fetchCount, initialFetches);
    } finally {
      cache.stop();
      server.close();
    }
  });

  it("validates providers at startup, skips invalid endpoints, and shuts unauthed providers", async () => {
    const cfg = loadConfig({
      DEFAULT_PROVIDER: "kilo",
      KILO_BASE_URL: "https://kilo.example.test/api/openrouter",
      KILO_API_KEY: "bad-token",
      KILO_ANONYMOUS_FALLBACK: "true",
      ANTHROPIC_BASE_URL: "not-a-valid-url",
      OPENAI_BASE_URL: "https://openai.example.test/v1",
      OPENAI_API_KEY: "bad-openai-key",
      GROQ_BASE_URL: "https://groq.example.test/openai/v1",
      // No GROQ_API_KEY -> tests "anonymous" and gets rejected
      DEEPSEEK_BASE_URL: "https://down.example.test/v1",
      DEEPSEEK_API_KEY: "sk-ds",
    });

    const probedCalls: Array<{ id: string; credential: string }> = [];
    const results = await validateAllProviders(cfg, {
      probe: async (provider, credential) => {
        probedCalls.push({ id: provider.id, credential });
        if (provider.id === "kilo") {
          return credential === "anonymous"
            ? { reachable: true, authenticated: true, reason: "Authenticated anonymously" }
            : { reachable: true, authenticated: false, reason: "Invalid token" };
        }
        if (provider.id === "deepseek") {
          return { reachable: false, authenticated: false, reason: "Connection refused" };
        }
        return { reachable: true, authenticated: false, reason: "HTTP 401" };
      },
    });

    // Invalid URL skipped without probing
    assert.equal(results.get("anthropic")?.status, "skipped");
    assert.equal(results.get("anthropic")?.active, false);
    assert.equal(
      probedCalls.some((c) => c.id === "anthropic"),
      false
    );

    // Unset endpoint skipped without probing
    assert.equal(results.get("mistral")?.status, "skipped");
    assert.equal(results.get("mistral")?.active, false);

    // Kilo fell back to anonymous and became active
    assert.equal(results.get("kilo")?.status, "active");
    assert.equal(results.get("kilo")?.active, true);
    assert.equal(results.get("kilo")?.authMode, "anonymous");

    // OpenAI bad key & Groq missing/anonymous rejected -> unauthenticated
    assert.equal(results.get("openai")?.status, "unauthenticated");
    assert.equal(results.get("openai")?.active, false);
    assert.equal(results.get("groq")?.status, "unauthenticated");
    assert.equal(results.get("groq")?.active, false);
    assert.equal(
      probedCalls.some((c) => c.id === "groq" && c.credential === "anonymous"),
      true
    );

    // DeepSeek unreachable -> unavailable
    assert.equal(results.get("deepseek")?.status, "unavailable");
    assert.equal(results.get("deepseek")?.active, false);

    // ModelCache only refreshes active providers (kilo only)
    const polledIds: string[] = [];
    const cache = new ModelCache(cfg, {
      validationResults: results,
      fetcher: async (provider) => {
        polledIds.push(provider.id);
        return [
          {
            provider: provider.id,
            subProvider: null,
            id: "kilo-auto/free",
            name: "Auto Free",
            fullId: "kilo/kilo-auto/free",
            created: 0,
            ownedBy: "kilo",
          },
        ];
      },
    });
    await cache.refreshAll();
    assert.deepEqual(polledIds, ["kilo"]);

    const app = createApp(cfg, {
      modelCache: cache,
      startModelCache: false,
      validationResults: results,
    });
    const server = await new Promise<import("node:http").Server>((resolve) => {
      const s = app.listen(0, "127.0.0.1", () => resolve(s));
    });

    try {
      const addr = server.address();
      assert.ok(addr && typeof addr !== "string");
      const url = `http://127.0.0.1:${addr.port}`;

      // /health exposes validation states
      const healthRes = await fetch(`${url}/health`);
      assert.equal(healthRes.status, 200);
      const health = (await healthRes.json()) as {
        providers: Array<{ id: string; active: boolean; status: string }>;
      };
      assert.equal(health.providers.find((p) => p.id === "kilo")?.active, true);
      assert.equal(health.providers.find((p) => p.id === "openai")?.status, "unauthenticated");

      // Requests to shut-down provider fail immediately without upstream call
      const blockedOpenAI = await fetch(`${url}/v1/chat/completions`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          model: "openai/gpt-4o",
          messages: [{ role: "user", content: "hi" }],
        }),
      });
      assert.equal(blockedOpenAI.status, 401);

      const blockedSkipped = await fetch(`${url}/v1/messages`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "anthropic-version": "2023-06-01",
          "x-provider": "anthropic",
        },
        body: JSON.stringify({
          model: "claude-sonnet-4",
          max_tokens: 16,
          messages: [{ role: "user", content: "hi" }],
        }),
      });
      assert.equal(blockedSkipped.status, 503);
    } finally {
      cache.stop();
      server.close();
    }
  });

  it("retries transient 429/503 errors, tracks usage, supports multi-keys and /admin/revalidate", async () => {
    const cfg = loadConfig({
      GATEWAY_API_KEYS: "key-alpha,key-beta",
      KILO_BASE_URL: "https://kilo.example.test/api/openrouter",
      OPENAI_BASE_URL: "https://openai.example.test/v1",
      OPENAI_API_KEY: "sk-valid",
    });

    // Transient retry check on withOpenAIProvider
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

    let openaiUp = false;
    const probeFn = async (provider: { id: string }) => {
      if (provider.id === "kilo") {
        return { reachable: true, authenticated: true, reason: "ok" };
      }
      if (provider.id === "openai") {
        return openaiUp
          ? { reachable: true, authenticated: true, reason: "back online" }
          : { reachable: false, authenticated: false, reason: "booting" };
      }
      return { reachable: true, authenticated: false, reason: "401" };
    };

    const validationResults = await validateAllProviders(cfg, { probe: probeFn });
    assert.equal(validationResults.get("openai")?.status, "unavailable");

    const tracker = new UsageTracker();
    tracker.record({ provider: "kilo", inputTokens: 12, outputTokens: 8 });

    const cache = new ModelCache(cfg, {
      validationResults,
      fetcher: async (provider) => [
        {
          provider: provider.id,
          subProvider: null,
          id: `${provider.id}-m1`,
          name: `${provider.id} M1`,
          fullId: `${provider.id}/${provider.id}-m1`,
          created: 0,
          ownedBy: provider.id,
          contextLength: 128000,
          maxOutputTokens: 8192,
          isFree: provider.id === "kilo",
        },
      ],
    });
    await cache.refreshAll();

    const app = createApp(cfg, {
      modelCache: cache,
      startModelCache: false,
      validationResults,
      usageTracker: tracker,
      probe: probeFn,
    });
    const server = await new Promise<import("node:http").Server>((resolve) => {
      const s = app.listen(0, "127.0.0.1", () => resolve(s));
    });

    try {
      const addr = server.address();
      assert.ok(addr && typeof addr !== "string");
      const url = `http://127.0.0.1:${addr.port}`;

      const usageRes = await fetch(`${url}/usage`, {
        headers: { Authorization: "Bearer key-beta" },
      });
      assert.equal(usageRes.status, 200);
      const usageJson = (await usageRes.json()) as {
        totals: { totalTokens: number; requests: number };
      };
      assert.equal(usageJson.totals.requests, 1);
      assert.equal(usageJson.totals.totalTokens, 20);

      // Enriched model limits exposed on /v1/models
      const modelsRes = await fetch(`${url}/v1/models`, {
        headers: { Authorization: "Bearer key-alpha" },
      });
      const modelsJson = (await modelsRes.json()) as {
        data: Array<{ context_length?: number; max_output_tokens?: number; is_free?: boolean }>;
      };
      assert.equal(modelsJson.data[0]?.context_length, 128000);
      assert.equal(modelsJson.data[0]?.max_output_tokens, 8192);
      assert.equal(modelsJson.data[0]?.is_free, true);

      // Revalidate after OpenAI recovers
      openaiUp = true;
      const revalRes = await fetch(`${url}/admin/revalidate`, {
        method: "POST",
        headers: { Authorization: "Bearer key-alpha" },
      });
      assert.equal(revalRes.status, 200);
      assert.equal(validationResults.get("openai")?.active, true);

      const catalogAfter = await cache.getCatalog();
      assert.equal(catalogAfter.total, 2);

      // Unauthenticated /health hides provider internals when gateway keys are set; lowercase bearer works
      const unauthHealth = await fetch(`${url}/health`);
      const unauthHealthJson = (await unauthHealth.json()) as { providers?: unknown };
      assert.equal(unauthHealthJson.providers, undefined);

      const authedHealth = await fetch(`${url}/health`, {
        headers: { Authorization: "bearer key-alpha" },
      });
      const authedHealthJson = (await authedHealth.json()) as { providers?: unknown[] };
      assert.ok(Array.isArray(authedHealthJson.providers));

      // No wildcard CORS by default
      assert.equal(unauthHealth.headers.get("access-control-allow-origin"), null);

      // Malformed model ID & missing request bodies return 400 (not 500)
      const badModel = await fetch(`${url}/v1/models/%E0%A4%A`, {
        headers: { Authorization: "Bearer key-alpha" },
      });
      assert.equal(badModel.status, 400);

      const badChat = await fetch(`${url}/v1/chat/completions`, {
        method: "POST",
        headers: { Authorization: "Bearer key-alpha", "content-type": "application/json" },
        body: JSON.stringify({ model: "kilo-auto/free" }),
      });
      assert.equal(badChat.status, 400);

      const badComp = await fetch(`${url}/v1/completions`, {
        method: "POST",
        headers: { Authorization: "Bearer key-alpha" },
      });
      assert.equal(badComp.status, 400);
    } finally {
      cache.stop();
      server.close();
    }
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
  });
});
