import assert from "node:assert/strict";
import { describe, it } from "node:test";
import http from "node:http";
import {
  extractSubProvider,
  loadConfig,
  withOpenAIProvider,
  type CachedModel,
  type UnifiedModelsCatalog,
} from "@gateway/shared";
import { ModelCache } from "../../services/modelCache.js";
import { UsageTracker } from "../../services/usageTracker.js";
import { validateAllProviders } from "../../services/providerValidator.js";
import { createTestApp } from "../support/startGateway.js";
import type { ProviderConfig, ProviderId, ProviderValidationResult } from "@gateway/shared";
import type { ProviderCredentialProbe } from "../../services/providerValidator.js";

describe("HTTP endpoints (offline)", () => {
  it("serves /health, enforces optional auth, and counts tokens", async () => {
    const cfg = loadConfig({ GATEWAY_API_KEY: "secret-123" });
    const app = createTestApp(cfg).app;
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

    assert.equal((await import("../../services/modelCache.js")).DEFAULT_MODEL_REFRESH_INTERVAL_MS, 30_000);
    await cache.refreshAll();
    const initialFetches = fetchCount;
    assert.equal(initialFetches, 3);

    const app = createTestApp(cfg, { createAppOptions: { modelCache: cache } }).app;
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

    const app = createTestApp(cfg).app;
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
    const probeFn: ProviderCredentialProbe = async (provider: ProviderConfig) => {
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

    const app = createTestApp(cfg, {
      createAppOptions: {
        modelCache: cache,
        validationResults,
        usageTracker: tracker,
        probe: probeFn,
      },
    }).app;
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

  it("fails closed on protected endpoints when GATEWAY_API_KEY is missing, while serving unauthed /health", async () => {
    const emptyCfg = loadConfig({});
    const app = createTestApp(emptyCfg).app;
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
});

