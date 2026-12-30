import { randomUUID } from "node:crypto";
import type { ProviderConfig } from "@gateway/shared";

export type DeepAIChatRequest = {
  messages: Array<{ role: string; content: string }>;
  model: string;
};

export type DeepAIChatResult = { text: string };

const DEFAULT_TIMEOUT_MS = 120_000;

export async function deepaiChat(
  provider: ProviderConfig,
  req: DeepAIChatRequest,
  signal: AbortSignal
): Promise<DeepAIChatResult> {
  const baseUrl = provider.baseURL.replace(/\/$/, "");
  const form = new FormData();
  form.append("chat_style", "chat");
  form.append("language", "en");
  form.append("web_access_enabled", "false");
  form.append("sandbox_enabled", "false");
  form.append("chatHistory", JSON.stringify(req.messages));
  form.append("model", req.model || "standard");
  form.append("session_uuid", randomUUID());
  form.append("sensitivity_request_id", randomUUID());
  form.append("tool_activity_support", "1");
  form.append("thinking_image_tool_support", "1");
  form.append("hacker_is_stinky", "very_stinky");
  form.append("enabled_tools", JSON.stringify(["image_generator", "image_editor"]));

  const headers: Record<string, string> = { ...(provider.defaultHeaders ?? {}) };
  if (provider.apiKey) headers["api-key"] = provider.apiKey;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), DEFAULT_TIMEOUT_MS);
  const onAbort = () => controller.abort();
  signal.addEventListener("abort", onAbort);

  const res = await (async () => {
    try {
      return await fetch(`${baseUrl}/hacking_is_a_serious_crime`, {
        method: "POST",
        headers,
        body: form,
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
      signal.removeEventListener("abort", onAbort);
    }
  })();

  const text = await res.text();
  if (!res.ok) {
    const err: any = new Error(`DeepAI HTTP ${res.status}: ${text.slice(0, 200)}`);
    err.status = res.status;
    err.body = text;
    throw err;
  }
  return { text };
}
