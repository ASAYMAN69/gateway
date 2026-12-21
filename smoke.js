import Anthropic from "@anthropic-ai/sdk";
import OpenAI from "openai";

const DEFAULT_BASE_URL = "https://gateway.shibir.xyz";
const MODEL = "kilo-auto/free";

function parseArgs(argv) {
  let key = process.env.GATEWAY_API_KEY || "";
  let baseUrl = DEFAULT_BASE_URL;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg.startsWith("--key=")) {
      key = arg.slice("--key=".length).trim();
    } else if (arg === "--key" && argv[i + 1]) {
      key = argv[++i].trim();
    } else if (arg.startsWith("--url=")) {
      baseUrl = arg.slice("--url=".length).trim().replace(/\/+$/, "");
    } else if (arg === "--url" && argv[i + 1]) {
      baseUrl = argv[++i].trim().replace(/\/+$/, "");
    }
  }

  return { key, baseUrl };
}

const { key, baseUrl } = parseArgs(process.argv.slice(2));

if (!key) {
  console.error("Usage: node smoke.js --key=<GATEWAY_API_KEY> [--url=https://gateway.shibir.xyz]");
  process.exit(1);
}

async function run() {
  console.log(`Target: ${baseUrl}`);
  console.log(`Model:  ${MODEL}\n`);

  // 1. Authenticated /health check
  const healthRes = await fetch(`${baseUrl}/health`, {
    headers: { Authorization: `Bearer ${key}` },
  });
  if (!healthRes.ok) {
    throw new Error(`/health failed with HTTP ${healthRes.status}: ${await healthRes.text()}`);
  }
  const health = await healthRes.json();
  console.log("[1/5] /health:", JSON.stringify({
    status: health.status,
    defaultProvider: health.defaultProvider,
    queues: health.queues,
    kilo: health.providers?.find((p) => p.id === "kilo"),
  }, null, 2));

  // 2. Cached /models check
  const catalogRes = await fetch(`${baseUrl}/models?provider=kilo`, {
    headers: { Authorization: `Bearer ${key}` },
  });
  if (!catalogRes.ok) {
    throw new Error(`/models failed with HTTP ${catalogRes.status}: ${await catalogRes.text()}`);
  }
  const catalog = await catalogRes.json();
  console.log(`\n[2/5] /models?provider=kilo -> total cached: ${catalog.total}`);

  // 3. OpenAI SDK (non-streaming)
  const openai = new OpenAI({
    baseURL: `${baseUrl}/v1`,
    apiKey: key,
  });

  const chatRes = await openai.chat.completions.create({
    model: MODEL,
    messages: [{ role: "user", content: "Reply in one short sentence: confirm OpenAI gateway works." }],
    max_tokens: 256,
  });
  const chatMsg = chatRes.choices[0]?.message;
  console.log("\n[3/5] OpenAI chat.completions (non-streaming):");
  console.log("  model:", chatRes.model);
  console.log("  content:", chatMsg?.content ?? "(empty)");
  if (chatMsg?.reasoning) console.log("  reasoning:", chatMsg.reasoning);
  console.log("  usage:", chatRes.usage);

  // 4. OpenAI SDK (streaming)
  console.log("\n[4/5] OpenAI chat.completions (streaming):");
  process.stdout.write("  output: ");
  const chatStream = await openai.chat.completions.create({
    model: MODEL,
    messages: [{ role: "user", content: "Count 1, 2, 3." }],
    max_tokens: 256,
    stream: true,
  });
  let streamHasText = false;
  for await (const chunk of chatStream) {
    const delta = chunk.choices[0]?.delta;
    if (delta?.content) {
      streamHasText = true;
      process.stdout.write(delta.content);
    }
  }
  if (!streamHasText) process.stdout.write("(model spent tokens on reasoning only)");
  console.log("\n");

  // 5. Anthropic SDK (non-streaming + streaming)
  const anthropic = new Anthropic({
    baseURL: baseUrl,
    apiKey: key,
  });

  const msgRes = await anthropic.messages.create({
    model: MODEL,
    max_tokens: 256,
    messages: [{ role: "user", content: "Reply in one short sentence: confirm Anthropic gateway works." }],
  });
  console.log("[5/5] Anthropic messages.create (non-streaming):");
  console.log("  model:", msgRes.model);
  console.log("  stop_reason:", msgRes.stop_reason);
  console.log("  content:", JSON.stringify(msgRes.content));
  console.log("  usage:", msgRes.usage);

  process.stdout.write("\n[Bonus] Anthropic messages.stream (streaming): ");
  const msgStream = anthropic.messages.stream({
    model: MODEL,
    max_tokens: 256,
    messages: [{ role: "user", content: "Say hello in 3 words." }],
  });
  for await (const event of msgStream) {
    if (event.type === "content_block_delta" && event.delta.type === "text_delta") {
      process.stdout.write(event.delta.text);
    }
  }
  const finalMsg = await msgStream.finalMessage();
  console.log("\n  final usage:", finalMsg.usage);
  console.log("\nSmoke check completed.");
}

run().catch((err) => {
  console.error("\nSmoke check failed:", err?.message || err);
  process.exit(1);
});
