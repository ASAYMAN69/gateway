import type { Response } from "express";

export function initSSE(res: Response): void {
  res.status(200);
  res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders();
}

export function writeSSEEvent(
  res: Response,
  eventName: string | undefined,
  data: unknown
): void {
  if (eventName === undefined || eventName === "") {
    res.write(`data: ${JSON.stringify(data)}\n\n`);
  } else {
    res.write(`event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`);
  }
}

export function writeSSEDone(res: Response): void {
  res.write("data: [DONE]\n\n");
}