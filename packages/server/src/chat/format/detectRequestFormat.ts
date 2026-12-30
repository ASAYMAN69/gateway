import type { Request } from "express";

export type ProtocolFormat = "openai" | "anthropic";

export function countProtocolSignals(body: Record<string, unknown>): {
  anthropicSignals: number;
  openaiSignals: number;
} {
  let anthropicSignals = 0;
  let openaiSignals = 0;

  if (body.system !== undefined) anthropicSignals += 2;
  if (Array.isArray(body.stop_sequences)) anthropicSignals += 2;
  if (body.thinking !== undefined || body.output_config !== undefined || body.metadata !== undefined) {
    anthropicSignals += 2;
  }

  if (
    body.max_completion_tokens !== undefined ||
    body.response_format !== undefined ||
    body.stream_options !== undefined ||
    body.reasoning_effort !== undefined ||
    body.frequency_penalty !== undefined ||
    body.presence_penalty !== undefined ||
    body.seed !== undefined ||
    body.n !== undefined ||
    body.parallel_tool_calls !== undefined ||
    body.logit_bias !== undefined
  ) {
    openaiSignals += 2;
  }

  if (Array.isArray(body.tools)) {
    for (const tool of body.tools) {
      if (!tool || typeof tool !== "object") continue;
      const t = tool as Record<string, unknown>;
      if ("input_schema" in t && t.type !== "function") anthropicSignals += 2;
      if (t.type === "function" && "function" in t) openaiSignals += 2;
    }
  }

  if (typeof body.tool_choice === "string") {
    openaiSignals += 2;
  } else if (body.tool_choice && typeof body.tool_choice === "object") {
    const tcType = (body.tool_choice as { type?: unknown }).type;
    if (tcType === "function") openaiSignals += 2;
    else if (tcType === "any" || tcType === "tool" || tcType === "auto" || tcType === "none") {
      anthropicSignals += 2;
    }
  }

  if (Array.isArray(body.messages)) {
    for (const msg of body.messages) {
      if (!msg || typeof msg !== "object") continue;
      const m = msg as Record<string, unknown>;
      if (m.role === "system" || m.role === "developer" || m.role === "tool") {
        openaiSignals += 2;
      }
      if (Array.isArray(m.tool_calls) || m.tool_call_id !== undefined) {
        openaiSignals += 2;
      }
      if (Array.isArray(m.content)) {
        for (const part of m.content) {
          if (!part || typeof part !== "object") continue;
          const p = part as Record<string, unknown>;
          if (
            p.type === "tool_use" ||
            p.type === "tool_result" ||
            p.type === "document" ||
            (p.type === "image" && "source" in p)
          ) {
            anthropicSignals += 2;
          }
          if (p.type === "image_url" || p.type === "input_audio" || p.type === "file") {
            openaiSignals += 2;
          }
        }
      }
    }
  }

  return { anthropicSignals, openaiSignals };
}

/**
 * Detect whether an incoming chat/messages payload is formatted in Anthropic
 * style or OpenAI style so any endpoint can translate both request and response
 * cleanly to match the caller's protocol.
 */
export function detectRequestFormat(
  req: Request,
  body: Record<string, unknown>,
  defaultFormat: ProtocolFormat
): ProtocolFormat {
  const { anthropicSignals, openaiSignals } = countProtocolSignals(body);

  if (anthropicSignals > 0 && openaiSignals === 0) return "anthropic";
  if (openaiSignals > 0 && anthropicSignals === 0) return "openai";

  if (defaultFormat === "openai" && req.headers["anthropic-version"]) {
    return "anthropic";
  }

  return defaultFormat;
}