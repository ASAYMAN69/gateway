import type Anthropic from "@anthropic-ai/sdk";
import type OpenAI from "openai";

/**
 * Flatten OpenAI chat content into Anthropic content block params.
 * Text passes through, data-URL images become base64/url images, and files
 * become documents (base64) or a text placeholder.
 */
export function contentPartsToAnthropicBlocks(
  content: string | OpenAI.Chat.ChatCompletionContentPart[] | null | undefined
): Anthropic.ContentBlockParam[] {
  if (!content) return [];
  if (typeof content === "string") {
    return content ? [{ type: "text", text: content }] : [];
  }

  const blocks: Anthropic.ContentBlockParam[] = [];
  for (const part of content) {
    if (part.type === "text") {
      if (part.text) blocks.push({ type: "text", text: part.text });
    } else if (part.type === "image_url") {
      const url = part.image_url.url;
      const match = /^data:([^;]+);base64,(.+)$/.exec(url);
      if (match) {
        blocks.push({
          type: "image",
          source: {
            type: "base64",
            media_type: match[1] as "image/jpeg" | "image/png" | "image/gif" | "image/webp",
            data: match[2],
          },
        });
      } else {
        blocks.push({
          type: "image",
          source: { type: "url", url },
        });
      }
    } else if (part.type === "file") {
      const fileData = part.file?.file_data;
      const match = fileData ? /^data:([^;]+);base64,(.+)$/.exec(fileData) : null;
      if (match && match[1] === "application/pdf") {
        blocks.push({
          type: "document",
          source: {
            type: "base64",
            media_type: "application/pdf",
            data: match[2],
          },
        });
      } else if (fileData) {
        blocks.push({
          type: "text",
          text: `[File: ${part.file?.filename || "attachment"}]`,
        });
      }
    }
  }
  return blocks;
}

/**
 * Append blocks to the message list, coalescing into a trailing message with the
 * same role and flattening a lone text block into a string.
 */
export function pushMergedMessage(
  messages: Anthropic.MessageParam[],
  role: "user" | "assistant",
  blocks: Anthropic.ContentBlockParam[]
): void {
  if (blocks.length === 0) return;

  const prev = messages[messages.length - 1];
  if (prev && prev.role === role) {
    const prevBlocks: Anthropic.ContentBlockParam[] =
      typeof prev.content === "string"
        ? prev.content
          ? [{ type: "text", text: prev.content }]
          : []
        : [...prev.content];
    prev.content = [...prevBlocks, ...blocks];
    return;
  }

  if (blocks.length === 1 && blocks[0].type === "text") {
    messages.push({ role, content: blocks[0].text });
  } else {
    messages.push({ role, content: blocks });
  }
}