import type { Response } from "express";
import { openAIResponseToAnthropic, type ProviderConfig } from "@gateway/shared";
import { deepaiChat, toOpenAIChatCompletion } from "../../services/deepai/index.js";
import type { UsageTracker } from "../../services/usageTracker.js";
import type { ProtocolFormat } from "../format/detectRequestFormat.js";

export type DeepAIExecInput = {
  res: Response;
  format: ProtocolFormat;
  rawBody: Record<string, unknown>;
  requestedModel: string | undefined;
  provider: ProviderConfig;
  model: string;
  isStream: boolean;
  usageTracker?: UsageTracker;
  signal: AbortSignal;
};

export type ExecOutcome = { kind: "ok" } | { kind: "error"; error: unknown };

export function tosWarnEnabled(): boolean {
  const v = process.env.TOS_WARN;
  if (v === undefined) return true;
  return v === "1" || v.toLowerCase() === "true";
}

export async function executeDeepAICandidate(input: DeepAIExecInput): Promise<ExecOutcome> {
  const { res, format, rawBody, requestedModel, provider, model, isStream, usageTracker, signal } = input;
  if (isStream) {
    const err: any = new Error("DeepAI streaming is not supported");
    err.status = 501;
    return { kind: "error", error: err };
  }
  try {
    if (tosWarnEnabled()) {
      // eslint-disable-next-line no-console
      console.warn("[TOS_WARN] Using DeepAI provider may violate the provider's Terms of Service.");
    }
    const rawMessages = (rawBody.messages as Array<{ role: string; content: unknown }>) ?? [];
    const messages = rawMessages.map((m) => {
      let content = m.content;
      if (Array.isArray(content)) {
        content = content
          .map((p: any) => (typeof p === "string" ? p : p?.text ?? ""))
          .join("");
      } else if (typeof content !== "string") {
        content = content == null ? "" : String(content);
      }
      return { role: String(m.role), content: String(content) };
    });
    const result = await deepaiChat(provider, { messages, model }, signal);
    const completion = toOpenAIChatCompletion(result.text, model);
    usageTracker?.record({ provider: provider.id, inputTokens: 0, outputTokens: 0 });
    res.json(format === "anthropic" ? openAIResponseToAnthropic(completion, requestedModel || model) : completion);
    return { kind: "ok" };
  } catch (err) {
    usageTracker?.record({ provider: provider.id, error: true });
    return { kind: "error", error: err };
  }
}
EOF