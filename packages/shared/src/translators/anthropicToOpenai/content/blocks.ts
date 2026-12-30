import type Anthropic from "@anthropic-ai/sdk";
import type OpenAI from "openai";

/**
 * Flatten Anthropic content into a single text body for a tool result message.
 * Text passes through, images are summarized, other blocks are JSON-encoded.
 * Errors are prefixed with a marker.
 */
export function extractToolResultContent(
  content: string | Anthropic.ContentBlockParam[] | undefined,
  isError?: boolean
): string {
  let text = "";
  if (typeof content === "string") {
    text = content;
  } else if (Array.isArray(content)) {
    text = content
      .map((block) => {
        if (block.type === "text") return block.text;
        if (block.type === "image") {
          if (block.source.type === "url") {
            return `[Image: ${block.source.url}]`;
          }
          if (block.source.type === "base64") {
            return `[Image: ${block.source.media_type} omitted]`;
          }
          return "[Image omitted]";
        }
        return JSON.stringify(block);
      })
      .join("\n");
  }
  return isError ? `[Tool Error]\n${text}` : text;
}

/**
 * Convert Anthropic message blocks (excluding tool_results) into OpenAI content parts.
 * Images are embedded as data URLs or referenced by URL; documents become file/text parts.
 */
export function blocksToOpenAIContentParts(
  blocks: Anthropic.ContentBlockParam[]
): OpenAI.Chat.ChatCompletionContentPart[] {
  const parts: OpenAI.Chat.ChatCompletionContentPart[] = [];
  for (const block of blocks) {
    if (block.type === "text") {
      parts.push({ type: "text", text: block.text });
    } else if (block.type === "image") {
      if (block.source.type === "base64") {
        parts.push({
          type: "image_url",
          image_url: {
            url: `data:${block.source.media_type};base64,${block.source.data}`,
          },
        });
      } else if (block.source.type === "url") {
        parts.push({
          type: "image_url",
          image_url: { url: block.source.url },
        });
      }
    } else if (block.type === "document") {
      const docSource = block.source as {
        type: string;
        media_type?: string;
        data?: string;
        url?: string;
      };
      if (docSource.type === "base64" && docSource.data) {
        const mediaType = docSource.media_type || "application/pdf";
        parts.push({
          type: "file",
          file: {
            filename: "document.pdf",
            file_data: `data:${mediaType};base64,${docSource.data}`,
          },
        });
      } else if (docSource.type === "text" && docSource.data) {
        parts.push({ type: "text", text: docSource.data });
      } else if (docSource.type === "url" && docSource.url) {
        parts.push({ type: "text", text: `[Document URL: ${docSource.url}]` });
      }
    }
  }
  return parts;
}