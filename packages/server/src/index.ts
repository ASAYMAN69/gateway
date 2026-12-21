import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { loadConfig } from "@gateway/shared";
import { createApp } from "./app.js";
import type { ModelCache } from "./services/modelCache.js";
import { validateAllProviders } from "./services/providerValidator.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../../../.env") });

const config = loadConfig(process.env);
if (config.gatewayApiKeys.length === 0) {
  console.error(
    "[gateway] FATAL: GATEWAY_API_KEY (or GATEWAY_API_KEYS) must be set in .env. Refusing to start without API key protection."
  );
  process.exit(1);
}

console.log("[gateway] validating configured providers...");
const validationResults = await validateAllProviders(config);
let skippedCount = 0;
for (const result of validationResults.values()) {
  if (result.status === "skipped") {
    skippedCount += 1;
    continue;
  }
  console.log(
    `[gateway] provider=${result.id} status=${result.status} active=${result.active} authMode=${result.authMode} (${result.reason})`
  );
}
if (skippedCount > 0) {
  console.log(`[gateway] skipped ${skippedCount} unconfigured providers`);
}

const app = createApp(config, { validationResults });

const server = app.listen(config.port, config.host, () => {
  console.log(
    `[gateway] listening on http://${config.host}:${config.port} (default: ${config.defaultProvider}/${config.defaultModel})`
  );
});

function shutdown(): void {
  const cache = app.locals.modelCache as ModelCache | undefined;
  cache?.stop();
  server.close(() => process.exit(0));
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
