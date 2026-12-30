import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { loadConfig, resolveTarget } from "@gateway/shared";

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

