import assert from "node:assert/strict";
import http from "node:http";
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
import { buildAuthKeyStore } from "./middleware/auth.js";
import { DEFAULT_MODEL_REFRESH_INTERVAL_MS, ModelCache } from "./services/modelCache.js";
import {
  computeConcurrencyLimit,
  defaultProbeProviderCredential,
  ProviderValidationQueue,
  selectProbeModel,
  validateAllProviders,
} from "./services/providerValidator.js";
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

  it("loads and routes the newly added OpenAI-compatible providers", () => {
    const cfg = loadConfig({
      OPENCODE_API_KEY: "oc-test",
      AGENTROUTER_BASE_URL: "https://agentrouter.org",
      AGENTROUTER_API_KEY: "ar-test",
      CLINE_API_KEY: "cl-test",
      ZOOCODE_API_KEY: "zc-test",
      HF_TOKEN: "hf-test",
      CODEBUFF_API_KEY: "fb-test",
    });

    assert.equal(cfg.providers.opencode.baseURL, "https://opencode.ai/zen/v1");
    assert.equal(cfg.providers.agentrouter.baseURL, "https://agentrouter.org/v1");
    assert.equal(cfg.providers.cline.baseURL, "https://api.cline.bot/api/v1");
    assert.equal(cfg.providers.zoocode.baseURL, "https://www.zoocode.dev/api/gateway/v1");
    assert.equal(cfg.providers.hf.baseURL, "https://router.huggingface.co/v1");
    assert.equal(cfg.providers.hf.apiKey, "hf-test");
    assert.equal(cfg.providers.freebuff.baseURL, "https://www.codebuff.com/api/v1");
    assert.equal(cfg.providers.freebuff.apiKey, "fb-test");

    const hfPrefixed = resolveTarget(cfg, "huggingface/meta-llama/Llama-3.3-70B-Instruct");
    assert.equal(hfPrefixed.provider.id, "hf");
    assert.equal(hfPrefixed.model, "meta-llama/Llama-3.3-70B-Instruct");

    const fbHeader = resolveTarget(cfg, "codebuff/deepseek/deepseek-v4-flash", "codebuff");
    assert.equal(fbHeader.provider.id, "freebuff");
    assert.equal(fbHeader.model, "deepseek/deepseek-v4-flash");
  });

  it("includes OpenCode CLI OpenAI/Anthropic-compatible catalog and excludes copilot, cloudflare, and nvidia", () => {
    const cfg = loadConfig({
      CEREBRAS_API_KEY: "cb-test",
      FIREWORKS_API_KEY: "fw-test",
      RAYLINE_API_KEY: "rl-test",
      RAYLINE_BASE_URL: "https://api.rayline.ai/v1",
      ZHIPU_API_KEY: "zp-test",
    });

    assert.ok(Object.keys(cfg.providers).length >= 300);
    assert.equal("github-copilot" in cfg.providers, false);
    assert.equal("cloudflare-workers-ai" in cfg.providers, false);
    assert.equal("cloudflare-ai-gateway" in cfg.providers, false);
    assert.equal("nvidia" in cfg.providers, false);

    assert.equal(cfg.providers.cerebras.baseURL, "https://api.cerebras.ai/v1");
    assert.equal(cfg.providers.cerebras.type, "openai-compatible");
    assert.equal(cfg.providers["fireworks-ai"].baseURL, "https://api.fireworks.ai/inference/v1");
    assert.equal(cfg.providers["zai-coding-plan"].baseURL, "https://api.z.ai/api/coding/paas/v4");
    assert.equal(cfg.providers.rayline.type, "anthropic");
    assert.equal(cfg.providers.rayline.baseURL, "https://api.rayline.ai");

    const cbTarget = resolveTarget(cfg, "cerebras/llama-3.3-70b");
    assert.equal(cbTarget.provider.id, "cerebras");
    assert.equal(cbTarget.model, "llama-3.3-70b");

    const rlTarget = resolveTarget(cfg, "rayline/claude-sonnet-4");
    assert.equal(rlTarget.provider.id, "rayline");
    assert.equal(rlTarget.model, "claude-sonnet-4");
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

      const rootUnauth = await fetch(`${url}/`);
      assert.equal(rootUnauth.status, 401);

      const healthUnauth = await fetch(`${url}/health`);
      assert.equal(healthUnauth.status, 200);
      const healthUnauthJson = (await healthUnauth.json()) as { status: string; providers?: unknown };
      assert.equal(healthUnauthJson.status, "ok");
      assert.equal(healthUnauthJson.providers, undefined);

      const healthzUnauth = await fetch(`${url}/healthz`);
      assert.equal(healthzUnauth.status, 200);

      const healthAuthed = await fetch(`${url}/health`, {
        headers: { Authorization: "Bearer secret-123" },
      });
      assert.equal(healthAuthed.status, 200);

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
      GATEWAY_API_KEY: "test-gw-key",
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
      const catalogRes = await fetch(`${url}/models`, {
        headers: { Authorization: "Bearer test-gw-key" },
      });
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

      const filteredRes = await fetch(`${url}/v1/models/catalog?provider=kilo&subProvider=anthropic`, {
        headers: { Authorization: "Bearer test-gw-key" },
      });
      assert.equal(filteredRes.status, 200);
      const filtered = (await filteredRes.json()) as UnifiedModelsCatalog;
      assert.equal(filtered.total, 1);
      assert.equal(filtered.models[0]?.id, "anthropic/claude-opus-5.5");

      const allOpenAIRes = await fetch(`${url}/v1/models?provider=all`, {
        headers: { Authorization: "Bearer test-gw-key" },
      });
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
      GATEWAY_API_KEY: "test-gw-key",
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
      const healthRes = await fetch(`${url}/health`, {
        headers: { Authorization: "Bearer test-gw-key" },
      });
      assert.equal(healthRes.status, 200);
      const health = (await healthRes.json()) as {
        providers: Array<{ id: string; active: boolean; status: string }>;
      };
      assert.equal(health.providers.find((p) => p.id === "kilo")?.active, true);
      assert.equal(health.providers.find((p) => p.id === "openai")?.status, "unauthenticated");

      // Requests to shut-down provider fail immediately without upstream call
      const blockedOpenAI = await fetch(`${url}/v1/chat/completions`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          Authorization: "Bearer test-gw-key",
        },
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
          Authorization: "Bearer test-gw-key",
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

      // Unauthenticated /health returns 200 liveness + queue counts without exposing providers; lowercase bearer returns providers
      const unauthHealth = await fetch(`${url}/health`);
      assert.equal(unauthHealth.status, 200);
      const unauthHealthJson = (await unauthHealth.json()) as {
        status: string;
        queues?: { total: number };
        providers?: unknown;
      };
      assert.equal(unauthHealthJson.status, "ok");
      assert.ok((unauthHealthJson.queues?.total ?? 0) > 0);
      assert.equal(unauthHealthJson.providers, undefined);

      const authedHealth = await fetch(`${url}/health`, {
        headers: { Authorization: "bearer key-alpha" },
      });
      assert.equal(authedHealth.status, 200);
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

  it("translates Anthropic-style requests on OpenAI endpoints and OpenAI-style requests on Anthropic endpoints", async () => {
    const receivedUpstream: Array<{ path: string; body: Record<string, unknown> }> = [];

    const mockUpstream = http.createServer(async (req, res) => {
      const chunks: Buffer[] = [];
      for await (const c of req) chunks.push(c as Buffer);
      const body = JSON.parse(Buffer.concat(chunks).toString("utf8")) as Record<string, unknown>;
      receivedUpstream.push({ path: req.url || "", body });

      if (req.url === "/openai/chat/completions") {
        if (body.stream) {
          res.writeHead(200, { "Content-Type": "text/event-stream" });
          res.write(
            `data: ${JSON.stringify({
              id: "chatcmpl_mock",
              object: "chat.completion.chunk",
              created: 1,
              model: "mock-model",
              choices: [{ index: 0, delta: { role: "assistant", content: "Hello Anthropic!" }, finish_reason: null }],
            })}\n\n`
          );
          res.write(
            `data: ${JSON.stringify({
              id: "chatcmpl_mock",
              object: "chat.completion.chunk",
              created: 1,
              model: "mock-model",
              choices: [{ index: 0, delta: {}, finish_reason: "stop" }],
              usage: { prompt_tokens: 7, completion_tokens: 3, total_tokens: 10 },
            })}\n\n`
          );
          res.end("data: [DONE]\n\n");
          return;
        }
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            id: "chatcmpl_mock",
            object: "chat.completion",
            created: 1,
            model: "mock-model",
            choices: [
              {
                index: 0,
                message: { role: "assistant", content: "Anthropic reply from OpenAI upstream" },
                finish_reason: "stop",
              },
            ],
            usage: { prompt_tokens: 5, completion_tokens: 4, total_tokens: 9 },
          })
        );
        return;
      }

      if (req.url === "/anthropic/v1/messages") {
        if (body.stream) {
          res.writeHead(200, { "Content-Type": "text/event-stream" });
          res.write(
            `event: message_start\ndata: ${JSON.stringify({
              type: "message_start",
              message: {
                id: "msg_mock",
                type: "message",
                role: "assistant",
                model: "claude-mock",
                content: [],
                stop_reason: null,
                stop_sequence: null,
                usage: { input_tokens: 6, output_tokens: 0 },
              },
            })}\n\n`
          );
          res.write(
            `event: content_block_start\ndata: ${JSON.stringify({
              type: "content_block_start",
              index: 0,
              content_block: { type: "text", text: "" },
            })}\n\n`
          );
          res.write(
            `event: content_block_delta\ndata: ${JSON.stringify({
              type: "content_block_delta",
              index: 0,
              delta: { type: "text_delta", text: "Hello OpenAI!" },
            })}\n\n`
          );
          res.write(
            `event: content_block_stop\ndata: ${JSON.stringify({
              type: "content_block_stop",
              index: 0,
            })}\n\n`
          );
          res.write(
            `event: message_delta\ndata: ${JSON.stringify({
              type: "message_delta",
              delta: { stop_reason: "end_turn", stop_sequence: null },
              usage: { output_tokens: 2 },
            })}\n\n`
          );
          res.end(`event: message_stop\ndata: ${JSON.stringify({ type: "message_stop" })}\n\n`);
          return;
        }
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            id: "msg_mock",
            type: "message",
            role: "assistant",
            model: "claude-mock",
            content: [{ type: "text", text: "OpenAI reply from Anthropic upstream" }],
            stop_reason: "end_turn",
            stop_sequence: null,
            usage: { input_tokens: 8, output_tokens: 5 },
          })
        );
        return;
      }

      res.writeHead(404).end();
    });

    await new Promise<void>((resolve) => mockUpstream.listen(0, "127.0.0.1", () => resolve()));
    const upstreamAddr = mockUpstream.address();
    assert.ok(upstreamAddr && typeof upstreamAddr !== "string");
    const upstreamBase = `http://127.0.0.1:${upstreamAddr.port}`;

    const cfg = loadConfig({
      GATEWAY_API_KEY: "gw-secret",
      DEFAULT_PROVIDER: "kilo",
      KILO_BASE_URL: `${upstreamBase}/openai`,
      KILO_API_KEY: "kilo-key",
      ANTHROPIC_BASE_URL: `${upstreamBase}/anthropic`,
      ANTHROPIC_API_KEY: "ant-key",
    });

    const app = createApp(cfg, { startModelCache: false });
    const gwServer = await new Promise<http.Server>((resolve) => {
      const s = app.listen(0, "127.0.0.1", () => resolve(s));
    });

    try {
      const gwAddr = gwServer.address();
      assert.ok(gwAddr && typeof gwAddr !== "string");
      const gwUrl = `http://127.0.0.1:${gwAddr.port}`;

      // 1. Anthropic-style request -> OpenAI endpoint (/v1/chat/completions) -> Anthropic-style response
      const anthOnOpenAIEndpoint = await fetch(`${gwUrl}/v1/chat/completions`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-api-key": "gw-secret" },
        body: JSON.stringify({
          model: "kilo-auto/free",
          max_tokens: 128,
          system: "Speak Anthropic",
          stop_sequences: ["DONE"],
          messages: [{ role: "user", content: [{ type: "text", text: "hi" }] }],
        }),
      });
      assert.equal(anthOnOpenAIEndpoint.status, 200);
      const anthJson = (await anthOnOpenAIEndpoint.json()) as {
        type: string;
        role: string;
        content: Array<{ type: string; text: string }>;
        stop_reason: string;
      };
      assert.equal(anthJson.type, "message");
      assert.equal(anthJson.content[0]?.text, "Anthropic reply from OpenAI upstream");
      assert.equal(receivedUpstream[0]?.path, "/openai/chat/completions");
      assert.equal(
        (receivedUpstream[0]?.body.messages as Array<{ role: string }>)[0]?.role,
        "system"
      );

      // 2. Anthropic-style streaming request -> OpenAI endpoint (/v1/chat/completions) -> Anthropic SSE
      const anthStreamRes = await fetch(`${gwUrl}/v1/chat/completions`, {
        method: "POST",
        headers: { "content-type": "application/json", Authorization: "Bearer gw-secret" },
        body: JSON.stringify({
          model: "kilo-auto/free",
          max_tokens: 64,
          system: "Stream Anthropic",
          stream: true,
          messages: [{ role: "user", content: "hi" }],
        }),
      });
      const anthSseText = await anthStreamRes.text();
      assert.ok(anthSseText.includes("event: message_start"));
      assert.ok(anthSseText.includes("Hello Anthropic!"));
      assert.ok(anthSseText.includes("event: message_stop"));

      // 3. OpenAI-style request -> Anthropic endpoint (/v1/messages) -> OpenAI-style response
      const openAIOnAnthEndpoint = await fetch(`${gwUrl}/v1/messages`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          Authorization: "Bearer gw-secret",
          "x-provider": "anthropic",
        },
        body: JSON.stringify({
          model: "claude-mock",
          messages: [
            { role: "system", content: "Speak OpenAI" },
            { role: "user", content: "hi" },
          ],
          response_format: { type: "json_object" },
        }),
      });
      assert.equal(openAIOnAnthEndpoint.status, 200);
      const openaiJson = (await openAIOnAnthEndpoint.json()) as {
        object: string;
        choices: Array<{ message: { content: string } }>;
      };
      assert.equal(openaiJson.object, "chat.completion");
      assert.equal(
        openaiJson.choices[0]?.message.content,
        "OpenAI reply from Anthropic upstream"
      );
      assert.equal(receivedUpstream[2]?.path, "/anthropic/v1/messages");
      assert.ok(typeof receivedUpstream[2]?.body.system === "string");

      // 4. OpenAI-style streaming request -> Anthropic endpoint (/v1/messages) -> OpenAI SSE
      const openaiStreamRes = await fetch(`${gwUrl}/v1/messages`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          Authorization: "Bearer gw-secret",
          "x-provider": "anthropic",
        },
        body: JSON.stringify({
          model: "claude-mock",
          stream: true,
          messages: [
            { role: "system", content: "Stream OpenAI" },
            { role: "user", content: "hi" },
          ],
        }),
      });
      const openaiSseText = await openaiStreamRes.text();
      assert.ok(openaiSseText.includes("chat.completion.chunk"));
      assert.ok(openaiSseText.includes("Hello OpenAI!"));
      assert.ok(openaiSseText.includes("data: [DONE]"));
    } finally {
      gwServer.close();
      mockUpstream.close();
    }
  });

  it("selects free models when probing anonymously and binds 0.0.0.0 on Render", async () => {
    const renderCfg = loadConfig({ RENDER: "true" });
    assert.equal(renderCfg.host, "0.0.0.0");
    assert.equal(loadConfig({}).host, "127.0.0.1");

    assert.equal(
      selectProbeModel(
        [
          { id: "kilo-auto/efficient", isFree: false },
          { id: "kilo-auto/free", isFree: true },
        ],
        "kilo",
        "anonymous",
        "kilo-auto/free"
      ),
      "kilo-auto/free"
    );

    const mockKilo = http.createServer(async (req, res) => {
      if (req.url === "/models") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            data: [
              { id: "kilo-auto/efficient", isFree: false },
              { id: "kilo-auto/free", isFree: true },
            ],
          })
        );
        return;
      }
      if (req.url === "/chat/completions") {
        const chunks: Buffer[] = [];
        for await (const c of req) chunks.push(c as Buffer);
        const body = JSON.parse(Buffer.concat(chunks).toString("utf8")) as { model?: string };
        if (body.model === "kilo-auto/efficient") {
          res.writeHead(401, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ error: { code: "PAID_MODEL_AUTH_REQUIRED" } }));
          return;
        }
        res.writeHead(400, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: { message: "Input required: specify messages" } }));
        return;
      }
      res.writeHead(404).end();
    });

    await new Promise<void>((resolve) => mockKilo.listen(0, "127.0.0.1", () => resolve()));
    try {
      const addr = mockKilo.address();
      assert.ok(addr && typeof addr !== "string");
      const cfg = loadConfig({ KILO_BASE_URL: `http://127.0.0.1:${addr.port}` });
      const outcome = await defaultProbeProviderCredential(
        cfg.providers.kilo,
        "anonymous",
        "kilo-auto/free"
      );
      assert.equal(outcome.reachable, true);
      assert.equal(outcome.authenticated, true);
    } finally {
      mockKilo.close();
    }
  });

  it("fails closed on protected endpoints when GATEWAY_API_KEY is missing, while serving unauthed /health", async () => {
    const emptyCfg = loadConfig({});
    const app = createApp(emptyCfg, { startModelCache: false });
    const server = await new Promise<http.Server>((resolve) => {
      const s = app.listen(0, "127.0.0.1", () => resolve(s));
    });

    try {
      const addr = server.address();
      assert.ok(addr && typeof addr !== "string");
      const url = `http://127.0.0.1:${addr.port}`;

      const healthRes = await fetch(`${url}/health`);
      assert.equal(healthRes.status, 200);
      const healthzRes = await fetch(`${url}/healthz`);
      assert.equal(healthzRes.status, 200);

      const checks = [
        fetch(`${url}/`),
        fetch(`${url}/models`),
        fetch(`${url}/usage`),
        fetch(`${url}/v1/models`, { headers: { Authorization: "Bearer anything" } }),
        fetch(`${url}/admin/revalidate`, { method: "POST" }),
        fetch(`${url}/nonexistent`),
      ];
      const responses = await Promise.all(checks);
      for (const r of responses) {
        assert.equal(r.status, 401);
      }
    } finally {
      server.close();
    }
  });

  it("batches validation via sliding-window verified/stale queues and pre-loads secret keys in memory", async () => {
    assert.equal(computeConcurrencyLimit(undefined, 128 * 1024 * 1024), 8);
    assert.equal(computeConcurrencyLimit(undefined, 4096 * 1024 * 1024), 50);
    assert.equal(computeConcurrencyLimit(undefined, 16 * 1024 * 1024), 4);
    assert.equal(computeConcurrencyLimit(12, 16 * 1024 * 1024), 12);

    const cfg = loadConfig({
      GATEWAY_API_KEY: "mem-secret-1",
      GATEWAY_API_KEYS: "mem-secret-2",
      KILO_BASE_URL: "https://kilo.example.test/api/openrouter",
      OPENAI_BASE_URL: "https://openai.example.test/v1",
      OPENAI_API_KEY: "sk-openai",
      GROQ_BASE_URL: "https://groq.example.test/openai/v1",
      GROQ_API_KEY: "gsk-groq",
      MISTRAL_BASE_URL: "https://mistral.example.test/v1",
      MISTRAL_API_KEY: "mk-mistral",
    });

    const keyStore = buildAuthKeyStore(cfg);
    assert.equal(keyStore.keyBuffers.length, 2);

    let maxInFlight = 0;
    let inFlight = 0;
    const completionOrder: string[] = [];

    const queue = new ProviderValidationQueue(cfg, {
      concurrency: 2,
      probe: async (provider) => {
        inFlight += 1;
        maxInFlight = Math.max(maxInFlight, inFlight);
        try {
          if (provider.id === "kilo") {
            // Slow probe takes 60ms while the other worker drains openai -> groq -> mistral
            await new Promise((r) => setTimeout(r, 60));
            completionOrder.push(provider.id);
            return { reachable: true, authenticated: true, reason: "slow ok" };
          }
          await new Promise((r) => setTimeout(r, 5));
          completionOrder.push(provider.id);
          if (provider.id === "groq") {
            return { reachable: true, authenticated: false, reason: "bad groq key" };
          }
          return { reachable: true, authenticated: true, reason: "fast ok" };
        } finally {
          inFlight -= 1;
        }
      },
    });

    const runPromise = queue.start();
    // waitForProvider resolves as soon as that single provider finishes
    const openaiRes = await queue.waitForProvider("openai");
    assert.equal(openaiRes?.active, true);

    await runPromise;
    assert.ok(maxInFlight <= 2, `Expected concurrency <= 2, got ${maxInFlight}`);
    // Fast workers must finish before slow kilo completes (no batch barrier)
    assert.notEqual(completionOrder[completionOrder.length - 1], "mistral");

    const snap = queue.getSnapshot();
    assert.equal(snap.running, false);
    assert.equal(snap.pendingCount, 0);
    assert.equal(snap.verifiedCount, 3); // kilo, openai, mistral
    assert.equal(snap.staleCount, snap.total - 3);

    const app = createApp(cfg, {
      validationQueue: queue,
      authKeyStore: keyStore,
      startModelCache: false,
    });
    const server = await new Promise<http.Server>((resolve) => {
      const s = app.listen(0, "127.0.0.1", () => resolve(s));
    });

    try {
      const addr = server.address();
      assert.ok(addr && typeof addr !== "string");
      const url = `http://127.0.0.1:${addr.port}`;

      const pubHealth = await fetch(`${url}/health`);
      assert.equal(pubHealth.status, 200);
      const pubJson = (await pubHealth.json()) as {
        status: string;
        queues: { verified: number; stale: number; pending: number };
        verifiedQueue?: unknown;
      };
      assert.equal(pubJson.queues.verified, 3);
      assert.equal(pubJson.queues.pending, 0);
      assert.equal(pubJson.verifiedQueue, undefined);

      const authHealth = await fetch(`${url}/health`, {
        headers: { Authorization: "Bearer mem-secret-2" },
      });
      assert.equal(authHealth.status, 200);
      const authJson = (await authHealth.json()) as {
        verifiedQueue: Array<{ id: string }>;
        staleQueue: Array<{ id: string }>;
      };
      assert.equal(authJson.verifiedQueue.length, 3);
      assert.equal(authJson.staleQueue.length, snap.staleCount);
    } finally {
      server.close();
    }
  });
});
