import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { loadConfig } from "@gateway/shared";
import { createApp } from "./app.js";
import { buildAuthKeyStore } from "./middleware/auth.js";
import type { ModelCache } from "./services/modelCache.js";
import { ProviderValidationQueue } from "./services/providerValidator.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../../../.env") });

const config = loadConfig(process.env);
const authKeyStore = buildAuthKeyStore(config);
if (authKeyStore.keyBuffers.length === 0) {
  console.error(
    "[gateway] FATAL: GATEWAY_API_KEY (or GATEWAY_API_KEYS) must be set in .env. Refusing to start without API key protection."
  );
  process.exit(1);
}

const validationQueue = new ProviderValidationQueue(config);
const app = createApp(config, {
  validationQueue,
  validationResults: validationQueue.resultsMap,
  authKeyStore,
  startModelCache: false,
});

const modelCache = app.locals.modelCache as ModelCache;

console.log(
  `[gateway] loaded ${authKeyStore.keyBuffers.length} auth key(s) in memory; starting provider validation queue (concurrency=${validationQueue.getSnapshot().concurrency})...`
);

void validationQueue.start().then(() => {
  const snap = validationQueue.getSnapshot();
  for (const r of snap.verified) {
    console.log(
      `[gateway] verified provider=${r.id} authMode=${r.authMode} (${r.reason})`
    );
  }
  const nonSkippedStale = snap.stale.filter((r) => r.status !== "skipped");
  for (const r of nonSkippedStale) {
    console.log(
      `[gateway] stale provider=${r.id} status=${r.status} (${r.reason})`
    );
  }
  console.log(
    `[gateway] validation complete: verified=${snap.verifiedCount} stale=${snap.staleCount}`
  );
  modelCache.start();
  void modelCache.refreshAll({ force: true });
});

const server = app.listen(config.port, config.host, () => {
  console.log(
    `[gateway] listening on http://${config.host}:${config.port} (default: ${config.defaultProvider}/${config.defaultModel})`
  );
});

function shutdown(): void {
  modelCache?.stop();
  server.close(() => process.exit(0));
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
