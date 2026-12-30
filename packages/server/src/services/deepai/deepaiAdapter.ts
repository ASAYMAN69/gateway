import { randomUUID } from "node:crypto";

import type { ChatCompletion } from "openai/resources/chat/completions/completions";

export function toOpenAIChatCompletion(text: string, model: string): ChatCompletion {
  return {
    id: `chatcmpl-${randomUUID()}`,
    object: "chat.completion",
    created: Math.floor(Date.now() / 1000),
    model,
    choices: [
      {
        index: 0,
        message: { role: "assistant", content: text, refusal: null },
        finish_reason: "stop" as const,
        logprobs: null,
      },
    ],
    usage: { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 },
  };
}
