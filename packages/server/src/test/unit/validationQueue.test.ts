import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { loadConfig } from "@gateway/shared";
import type { ProviderConfig, ProviderId, ProviderValidationResult } from "@gateway/shared";
import {
  computeConcurrencyLimit,
  defaultProbeProviderCredential,
  ProviderValidationQueue,
  selectProbeModel,
  validateAllProviders,
} from "../../services/providerValidator.js";
import { createTestApp } from "../support/startGateway.js";
import { buildAuthKeyStore } from "../../middleware/auth.js";
import { ModelCache } from "../../services/modelCache.js";
import { UsageTracker } from "../../services/usageTracker.js";

describe("validation queue", () => {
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

    const app = createTestApp(cfg, {
      createAppOptions: {
        modelCache: cache,
        validationResults: results,
      },
    }).app;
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

    const app = createTestApp(cfg, {
      createAppOptions: {
        validationQueue: queue,
        authKeyStore: keyStore,
      },
    }).app;
    const server = await new Promise<import("node:http").Server>((resolve) => {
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

describe("default probe & concurrency", () => {
  it("selects free models when probing anonymously and binds 0.0.0.0 on Render", async () => {
    const http = await import("node:http");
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

  it("computes concurrency limits from free memory and explicit overrides", () => {
    assert.equal(computeConcurrencyLimit(undefined, 128 * 1024 * 1024), 8);
    assert.equal(computeConcurrencyLimit(undefined, 4096 * 1024 * 1024), 50);
    assert.equal(computeConcurrencyLimit(undefined, 16 * 1024 * 1024), 4);
    assert.equal(computeConcurrencyLimit(12, 16 * 1024 * 1024), 12);
  });
});