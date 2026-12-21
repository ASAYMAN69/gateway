import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { loadConfig } from "@gateway/shared";
import { createApp } from "./app.js";
import type { ModelCache } from "./services/modelCache.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../../../.env") });

const config = loadConfig(process.env);
const app = createApp(config);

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
