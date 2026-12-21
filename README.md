# Unified Anthropic + OpenAI Gateway

A lightweight Node.js monorepo providing a unified reverse proxy exposing **OpenAI-compatible** and **Anthropic-compatible** HTTP + SSE streaming endpoints over multiple AI providers (preconfigured with **Kilo AI**).

## Structure

```text
.
├── package.json              # npm workspaces root
├── tsconfig.base.json
├── .env                      # provider keys & base URLs (gitignored)
├── .env.example
└── packages/
    ├── shared/               # config, provider routing, OpenAI <-> Anthropic translators
    └── server/               # Express HTTP server & official SDK integration tests
```

## Endpoints

- `GET /health` / `GET /healthz` — unauthenticated liveness & queue status (`running`, `verified`, `stale`, `pending`); returns full `verifiedQueue`, `staleQueue`, and provider details when authenticated
- `GET /usage` (and `GET /v1/usage`) — per-provider request, error, and token usage totals
- `POST /admin/revalidate` — re-runs startup provider validation and refreshes the model cache
- **Unified Model Catalog (30s background memory cache)**:
  - `GET /models` (also `GET /v1/models/catalog` and `GET /v1/catalog`) — returns all cached models across every enabled provider, including `provider`, `subProvider` (when present, e.g. `openai`/`anthropic` inside `kilo`), `id`, `name`, `fullId`, `contextLength`, `maxOutputTokens`, `supportedParameters`, `pricing`, and `isFree`. Supports `?provider=`, `?subProvider=`, and `?q=` filters.
  - Background polling refreshes every `30s` in server memory so client requests never call upstream model APIs on flight.
- **OpenAI compatible** (`/v1/*` and `/openai/v1/*`):
  - `GET /v1/models` (`?provider=all` or `<provider>`) & `GET /v1/models/:id`
  - `POST /v1/chat/completions` (`stream: true | false`)
  - `POST /v1/completions` (`stream: true | false`)
  - `POST /v1/embeddings`
- **Anthropic compatible** (`/v1/*` and `/anthropic/v1/*`):
  - `GET /v1/models` & `GET /v1/models/:id`
  - `POST /v1/messages` (`stream: true | false`)
  - `POST /v1/messages/count_tokens`

## Provider Routing

Requests route to `DEFAULT_PROVIDER` (`kilo` by default) unless:
- An `x-provider: <provider>` header is sent (`kilo`, `openrouter`, `openai`, `anthropic`, `deepseek`, `groq`, `mistral`, `gemini`, `opencode`, `agentrouter`, `cline`, `zoocode`, `hf`, `freebuff`, plus **292** OpenCode CLI OpenAI/Anthropic-compatible providers from `packages/shared/src/opencodeProviders.ts`), or
- The `model` includes a configured provider prefix such as `openrouter/anthropic/claude-3.5-sonnet`, `openai/gpt-4o`, `cerebras/llama-3.3-70b`, or `hf/meta-llama/Llama-3.3-70B-Instruct`.

## Authentication & Cross-Protocol Translation

- **Gateway Secret (`.env`)**: `GATEWAY_API_KEY` (or comma-separated `GATEWAY_API_KEYS`) is **required**, pre-loaded into in-memory buffers at startup (`AuthKeyStore`), and fail-closed. Every endpoint except unauthenticated liveness checks (`GET /health`, `GET /healthz`) rejects missing/invalid keys with `401`. The server refuses to start if no gateway key is configured in `.env`.
- **Automatic Bidirectional Translation**: Both `/v1/chat/completions` and `/v1/messages` detect whether the incoming request body is OpenAI-style or Anthropic-style, translate it for the target upstream provider (`openai-compatible` or `anthropic`), and reply/stream in the same protocol style the caller sent.

## Startup Credential Validation

On startup/restart, a sliding-window `ProviderValidationQueue` (bounded by free RAM up to `50` concurrent probes, or `VALIDATION_CONCURRENCY`) validates configured providers in memory:
1. **Endpoint check**: Missing or invalid `*_BASE_URL` values immediately enter `staleQueue` (`skipped`) without consuming a worker slot.
2. **Availability & Auth check**: Reachable endpoints are tested with their configured `*_API_KEY` (or `"anonymous"` when omitted/falling back). Completed probes immediately move into `verifiedQueue` or `staleQueue` and release their worker slot for the next pending provider.
3. **Runtime isolation**: Providers in `staleQueue` stay disabled for the remainder of the server run—excluded from the 30s `ModelCache` polling loop and rejected on inference routes (`GET /health` with auth reports `verifiedQueue` and `staleQueue`).

## Usage

```bash
npm run build
npm start        # starts http://127.0.0.1:8787
npm run dev      # watch mode
npm test         # runs official OpenAI & Anthropic SDK integration tests
node smoke.js --key=<GATEWAY_API_KEY>   # live smoke test against https://gateway.shibir.xyz using kilo-auto/free
```

### OpenAI SDK

```ts
import OpenAI from "openai";

const client = new OpenAI({
  baseURL: "http://127.0.0.1:8787/v1",
  apiKey: "unused-or-gateway-key",
});
```

### Anthropic SDK

```ts
import Anthropic from "@anthropic-ai/sdk";

const client = new Anthropic({
  baseURL: "http://127.0.0.1:8787",
  apiKey: "unused-or-gateway-key",
});
```
