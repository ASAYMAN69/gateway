import http from "node:http";
import type { AddressInfo } from "node:net";

export interface UpstreamCapture {
  path: string;
  body: Record<string, unknown>;
}

export interface MockUpstream {
  server: http.Server;
  baseUrl: string;
  /** Requests received by the upstream, in arrival order. */
  received: UpstreamCapture[];
  stop: () => Promise<void>;
}

export interface MockUpstreamOptions {
  /** Respond to `/openai/chat/completions` (or override via handler). */
  handler?: (req: http.IncomingMessage, res: http.ServerResponse, body: Record<string, unknown>) => Promise<void>;
}

/**
 * Spins up a fake upstream that records request paths/bodies and responds with
 * canned OpenAI Chat Completions or Anthropic Messages responses (stream or
 * non-streaming) depending on `body.stream` and the requested path.
 */
export async function startMockUpstream(
  options: MockUpstreamOptions = {}
): Promise<MockUpstream> {
  const received: UpstreamCapture[] = [];

  const server = http.createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    const body = JSON.parse(Buffer.concat(chunks).toString("utf8")) as Record<string, unknown>;
    const path = req.url || "";
    received.push({ path, body });

    if (options.handler) {
      await options.handler(req, res, body);
      return;
    }

    if (path === "/openai/chat/completions") {
      if (body.stream) {
        res.writeHead(200, { "Content-Type": "text/event-stream" });
        res.write(
          `data: ${JSON.stringify({
            id: "chatcmpl_mock",
            object: "chat.completion.chunk",
            created: 1,
            model: "mock-model",
            choices: [
              { index: 0, delta: { role: "assistant", content: "Hello Anthropic!" }, finish_reason: null },
            ],
          })}\n\n`
        );
        res.write(
          `data: ${JSON.stringify({
            id: "chatcmpl_mock",
            object: "chat.completion.chunk",
            created: 1,
            model: "mock-model",
            choices: [{ index: 0, delta: {}, finish_reason: "stop" }],
            usage: { prompt_tokens: 7, completion_tokens: 3, total_tokens: 10 },
          })}\n\n`
        );
        res.end("data: [DONE]\n\n");
        return;
      }
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          id: "chatcmpl_mock",
          object: "chat.completion",
          created: 1,
          model: "mock-model",
          choices: [
            {
              index: 0,
              message: { role: "assistant", content: "Anthropic reply from OpenAI upstream" },
              finish_reason: "stop",
            },
          ],
          usage: { prompt_tokens: 5, completion_tokens: 4, total_tokens: 9 },
        })
      );
      return;
    }

    if (path === "/anthropic/v1/messages") {
      if (body.stream) {
        res.writeHead(200, { "Content-Type": "text/event-stream" });
        res.write(
          `event: message_start\ndata: ${JSON.stringify({
            type: "message_start",
            message: {
              id: "msg_mock",
              type: "message",
              role: "assistant",
              model: "claude-mock",
              content: [],
              stop_reason: null,
              stop_sequence: null,
              usage: { input_tokens: 6, output_tokens: 0 },
            },
          })}\n\n`
        );
        res.write(
          `event: content_block_start\ndata: ${JSON.stringify({
            type: "content_block_start",
            index: 0,
            content_block: { type: "text", text: "" },
          })}\n\n`
        );
        res.write(
          `event: content_block_delta\ndata: ${JSON.stringify({
            type: "content_block_delta",
            index: 0,
            delta: { type: "text_delta", text: "Hello OpenAI!" },
          })}\n\n`
        );
        res.write(
          `event: content_block_stop\ndata: ${JSON.stringify({
            type: "content_block_stop",
            index: 0,
          })}\n\n`
        );
        res.write(
          `event: message_delta\ndata: ${JSON.stringify({
            type: "message_delta",
            delta: { stop_reason: "end_turn", stop_sequence: null },
            usage: { output_tokens: 2 },
          })}\n\n`
        );
        res.end(`event: message_stop\ndata: ${JSON.stringify({ type: "message_stop" })}\n\n`);
        return;
      }
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          id: "msg_mock",
          type: "message",
          role: "assistant",
          model: "claude-mock",
          content: [{ type: "text", text: "OpenAI reply from Anthropic upstream" }],
          stop_reason: "end_turn",
          stop_sequence: null,
          usage: { input_tokens: 8, output_tokens: 5 },
        })
      );
      return;
    }

    res.writeHead(404).end();
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
  const addr = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  return {
    server,
    baseUrl,
    received,
    stop: () =>
      new Promise<void>((resolve) => {
        server.close(() => resolve());
      }),
  };
}

export interface ListeningServer {
  server: http.Server;
  baseUrl: string;
  close: () => Promise<void>;
}

/** Starts an HTTP server on an ephemeral loopback port and resolves its base URL. */
export async function listenOnPort(
  app: import("express").Express
): Promise<ListeningServer> {
  const server = await new Promise<http.Server>((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });
  const addr = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  return {
    server,
    baseUrl,
    close: () =>
      new Promise<void>((resolve) => {
        server.close(() => resolve());
      }),
  };
}

/** Convenience: await a mock upstream before further assertions (keeps flow readable). */
export const delay = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));