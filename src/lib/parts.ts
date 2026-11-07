import type { ModelMessage } from "ai";
import type { ItemKind, RunDetailItem } from "./types";

type TextPart = { type: "text"; text: string };
type FilePart = { type: "file"; mediaType: string; data: string; filename?: string };
type Part = TextPart | FilePart;

// Renders the run prompt for an item. Supports a {{filename}} placeholder.
export function buildItemPrompt(prompt: string, filename: string): string {
  return prompt.replace(/\{\{\s*filename\s*\}\}/g, filename);
}

// Builds the generateText messages for one item.
// AI SDK 7 unified part: { type: "file", data, mediaType } for both images and PDFs,
// with string data being either base64 or a data URL. docx/kind text files are inlined
// as text so text-only models can still handle them.
export function buildMessages(
  prompt: string,
  item: { filename: string; mime: string; kind: ItemKind; data: string },
): ModelMessage[] {
  const rendered = buildItemPrompt(prompt, item.filename);
  const parts: Part[] = [{ type: "text", text: rendered }];

  if (item.kind === "image") {
    parts.push({
      type: "file",
      mediaType: "image",
      data: `data:${item.mime};base64,${item.data}`,
    });
  } else if (item.kind === "pdf") {
    parts.push({
      type: "file",
      mediaType: "application/pdf",
      data: `data:application/pdf;base64,${item.data}`,
      filename: item.filename,
    });
  } else {
    // docx (pre-extracted) and plain text ride inside the prompt text.
    return [
      {
        role: "user",
        content: [
          {
            type: "text",
            text: `${rendered}\n\n--- ${item.filename} ---\n\n${item.data}`,
          },
        ],
      },
    ];
  }

  return [{ role: "user", content: parts }];
}
