import type { GatewayConfig } from "@gateway/shared";
import { createApp, type CreateAppOptions } from "../../app.js";
import { listenOnPort, type ListeningServer } from "./mockUpstream.js";

export interface TestAppOptions {
  /** Extra createApp options layered on top of the defaults. */
  createAppOptions?: Partial<CreateAppOptions>;
}

export interface TestApp {
  app: ReturnType<typeof createApp>;
  config: GatewayConfig;
  /** Listen on an ephemeral loopback port and expose `baseUrl`. */
  listen: () => Promise<ListeningServer>;
}

/**
 * Builds a gateway app with test-friendly defaults (background model-cache loop
 * disabled so requests are deterministic and fast) plus helpers to boot it.
 */
export function createTestApp(
  config: GatewayConfig,
  options: TestAppOptions = {}
): TestApp {
  const app = createApp(config, {
    startModelCache: false,
    ...options.createAppOptions,
  });

  return {
    app,
    config,
    listen: () => listenOnPort(app),
  };
}