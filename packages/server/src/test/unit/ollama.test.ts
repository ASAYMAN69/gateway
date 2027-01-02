import assert from "node:assert/strict";
import { describe, it, beforeEach, afterEach } from "node:test";
import { loadConfig } from "@gateway/shared";

describe("ollama env", () => {
  const saved = process.env.OLLAMA_BASE_URLS;
  afterEach(() => {
    if (saved === undefined) delete process.env.OLLAMA_BASE_URLS;
    else process.env.OLLAMA_BASE_URLS = saved;
  });

  it("disabled when unset", () => {
    delete process.env.OLLAMA_BASE_URLS;
    const cfg = loadConfig({});
    assert.equal(Object.keys(cfg.providers).filter((k) => k === "ollama" || k.startsWith("ollama-")).length, 0);
  });

  it("creates providers from list", () => {
    delete process.env.OLLAMA_BASE_URLS;
    const cfg = loadConfig({ OLLAMA_BASE_URLS: "http://1.2.3.4:50000, http://5.6.7.8:50000" });
    assert.ok(cfg.providers["ollama"]);
    assert.ok(cfg.providers["ollama-2"]);
    assert.equal(cfg.providers["ollama"].baseURL, "http://1.2.3.4:50000/v1");
    assert.equal(cfg.providers["ollama-2"].baseURL, "http://5.6.7.8:50000/v1");
  });
});
