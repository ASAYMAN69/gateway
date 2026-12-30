import assert from "node:assert/strict";
import { describe, it, beforeEach, afterEach } from "node:test";
import { loadConfig } from "@gateway/shared";
import { toOpenAIChatCompletion } from "../../services/deepai/deepaiAdapter.js";
import { tosWarnEnabled } from "../../chat/executors/deepaiExecutor.js";

describe("deepai config registration", () => {
  it("registers deepai when key present", () => {
    const cfg = loadConfig({ DEEPAI_API_KEY: "deepai-test-key" });
    assert.ok(cfg.providers.deepai);
    assert.equal(cfg.providers.deepai.id, "deepai");
  });

  it("does not crash when key missing", () => {
    const cfg = loadConfig({});
    assert.ok(cfg.providers.deepai);
    assert.equal(cfg.providers.deepai.apiKey, "");
  });
});

describe("deepai adapter translation", () => {
  it("wraps plain text into openai chat completion", () => {
    const c: any = toOpenAIChatCompletion("hello world", "standard");
    assert.equal(c.object, "chat.completion");
    assert.equal(c.choices[0].message.content, "hello world");
    assert.equal(c.choices[0].message.role, "assistant");
  });
});

describe("TOS_WARN toggle", () => {
  const orig = process.env.TOS_WARN;
  afterEach(() => {
    if (orig === undefined) delete process.env.TOS_WARN;
    else process.env.TOS_WARN = orig;
  });

  it("defaults on when unset", () => {
    delete process.env.TOS_WARN;
    assert.equal(tosWarnEnabled(), true);
  });

  it("off when 0", () => {
    process.env.TOS_WARN = "0";
    assert.equal(tosWarnEnabled(), false);
  });
});
EOF