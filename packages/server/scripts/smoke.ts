import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Anthropic from "@anthropic-ai/sdk";
import dotenv from "dotenv";
import OpenAI from "openai";
import { loadConfig } from "@gateway/shared";
import { createApp } from "../src/app.js";

// NOTE: Relocated from packages/server/src/test.ts. Behavior preserved, including the
// same .env lookup path (<repo root>/.env via src/../../../.env from the original file).
const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../../../.env") });

const config = loadConfig(process.env);
const gatewayKey = config.gatewayApiKeys[0];
if (!gatewayKey) {
  throw new Error("GATEWAY_API_KEY must be set in .env to run integration tests");
}
const app = createApp(config);

const server = await new Promise<import("node:http").Server>((resolve) => {
  const s = app.listen(0, "127.0.0.1", () => resolve(s));
});

const address = server.address();
if (!address || typeof address === "string") {
  throw new Error("Failed to bind ephemeral port");
}
const baseUrl = `http://127.0.0.1:${address.port}`;
const testModel = config.defaultModel;

console.log(`Testing gateway at ${baseUrl} using model=${testModel}`);

try {
  // 1. Unauthenticated /health succeeds with safe liveness summary; authenticated /health returns provider details
  const unauthHealth = await fetch(`${baseUrl}/health`);
  assert.equal(unauthHealth.status, 200);
  const unauthHealthJson = (await unauthHealth.json()) as { status: string; providers?: unknown };
  assert.equal(unauthHealthJson.status, "ok");
  assert.equal(unauthHealthJson.providers, undefined);

  const healthRes = await fetch(`${baseUrl}/health`, {
    headers: { Authorization: `Bearer ${gatewayKey}` },
  });
  assert.equal(healthRes.status, 200);
  const healthJson = (await healthRes.json()) as { status: string; defaultProvider: string };
  assert.equal(healthJson.status, "ok");
  console.log("✓ GET /health");

  const openai = new OpenAI({
    baseURL: `${baseUrl}/v1`,
    apiKey: gatewayKey,
  });

  const anthropic = new Anthropic({
    baseURL: baseUrl,
    apiKey: gatewayKey,
  });

  // 2. OpenAI models.list & models.retrieve
  const openaiModels = await openai.models.list();
  assert.ok(openaiModels.data.length > 0, "Expected non-empty OpenAI models list");
  const retrievedModel = await openai.models.retrieve(testModel);
  assert.equal(retrievedModel.id, testModel);
  console.log(`✓ OpenAI models.list (${openaiModels.data.length} models) & retrieve`);

  // 3. Anthropic models.list
  const anthropicModels = await anthropic.models.list();
  assert.ok(anthropicModels.data.length > 0, "Expected non-empty Anthropic models list");
  console.log(`✓ Anthropic models.list (${anthropicModels.data.length} models)`);

  // 4. OpenAI chat completion (non-streaming)
  const chatRes = await openai.chat.completions.create({
    model: testModel,
    messages: [{ role: "user", content: "Reply with the single word: OK" }],
    max_tokens: 128,
  });
  assert.ok(chatRes.choices[0]?.message, "Expected OpenAI choice message");
  console.log("✓ OpenAI chat.completions (non-streaming):", chatRes.choices[0].message.content);

  // 5. OpenAI chat completion (streaming)
  const chatStream = await openai.chat.completions.create({
    model: testModel,
    messages: [{ role: "user", content: "Say hi." }],
    max_tokens: 128,
    stream: true,
  });
  let openaiStreamChunks = 0;
  let openaiStreamText = "";
  for await (const chunk of chatStream) {
    openaiStreamChunks += 1;
    openaiStreamText += chunk.choices[0]?.delta?.content ?? "";
  }
  assert.ok(openaiStreamChunks > 0, "Expected OpenAI stream chunks");
  console.log(
    `✓ OpenAI chat.completions (streaming, ${openaiStreamChunks} chunks):`,
    JSON.stringify(openaiStreamText)
  );

  // 6. OpenAI legacy completions (non-streaming + streaming)
  const legacyRes = await openai.completions.create({
    model: testModel,
    prompt: "Reply with: LEGACY_OK",
    max_tokens: 128,
  });
  assert.equal(legacyRes.object, "text_completion");
  console.log("✓ OpenAI completions (non-streaming)");

  const legacyStream = await openai.completions.create({
    model: testModel,
    prompt: "Say bye.",
    max_tokens: 128,
    stream: true,
  });
  let legacyChunks = 0;
  for await (const _chunk of legacyStream) {
    legacyChunks += 1;
  }
  assert.ok(legacyChunks > 0, "Expected legacy completion stream chunks");
  console.log(`✓ OpenAI completions (streaming, ${legacyChunks} chunks)`);

  // 7. Anthropic messages.create (non-streaming)
  const msgRes = await anthropic.messages.create({
    model: testModel,
    max_tokens: 128,
    system: "You are concise.",
    messages: [{ role: "user", content: "Reply with the single word: ANTHROPIC_OK" }],
  });
  assert.equal(msgRes.type, "message");
  assert.equal(msgRes.role, "assistant");
  assert.ok(msgRes.content.length > 0, "Expected Anthropic content blocks");
  console.log("✓ Anthropic messages.create (non-streaming):", msgRes.content);

  // 8. Anthropic messages.stream (streaming)
  const msgStream = anthropic.messages.stream({
    model: testModel,
    max_tokens: 128,
    messages: [{ role: "user", content: "Count 1 2 3." }],
  });
  const finalMsg = await msgStream.finalMessage();
  assert.equal(finalMsg.type, "message");
  assert.ok(finalMsg.content.length > 0, "Expected streamed Anthropic final message");
  console.log("✓ Anthropic messages.stream (streaming):", finalMsg.content);

  // 9. Anthropic countTokens
  const tokenCount = await anthropic.messages.countTokens({
    model: testModel,
    messages: [{ role: "user", content: "Hello world!" }],
  });
  assert.ok(tokenCount.input_tokens > 0);
  console.log(`✓ Anthropic messages.countTokens (${tokenCount.input_tokens} tokens)`);

  console.log("\nAll gateway SDK tests passed!");
} finally {
  server.close();
}