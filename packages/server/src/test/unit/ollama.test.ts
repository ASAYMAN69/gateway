import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { loadConfig } from "@gateway/shared";

describe("ollama env", () => {
  it("disabled when unset", () => {
    const cfg = loadConfig({});
    assert.equal(Object.keys(cfg.providers).filter((k) => k.startsWith("ollama-")).length, 0);
  });

  it("creates providers from list", () => {
    const cfg = loadConfig({ OLLAMA_BASE_URLS: "http://1.2.3.4:50000, http://5.6.7.8:50000" });
    assert.ok(cfg.providers["ollama-1"]);
    assert.ok(cfg.providers["ollama-2"]);
    assert.equal(cfg.providers["ollama-1"].baseURL, "http://1.2.3.4:50000/v1");
  });
});
EOF