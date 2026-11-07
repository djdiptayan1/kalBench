import type { ItemKind, PreparedFile } from "./types";

export const ACCEPT_TYPES =
  ".png,.jpg,.jpeg,.webp,.gif,.bmp,.webp,.pdf,.docx,.txt,.csv,.json,.md,.log";

const TEXT_EXTS = new Set(["txt", "csv", "json", "md", "log"]);
const MAX_RAW_BYTES = 3 * 1024 * 1024; // base64 inflates ~1.35x; stay under serverless body limits
const MAX_IMAGE_DIM = 2048;

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

function kindOf(file: File): ItemKind | null {
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  if (file.type.startsWith("image/")) return "image";
  if (file.type === "application/pdf" || ext === "pdf") return "pdf";
  if (
    file.type ===
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document" ||
    ext === "docx"
  ) {
    return "docx";
  }
  if (file.type.startsWith("text/") || TEXT_EXTS.has(ext)) return "text";
  return null;
}

function arrayBufferToBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

async function readImage(
  file: File,
): Promise<{ data: string; mime: string; note?: string }> {
  try {
    const bmp = await createImageBitmap(file);
    const needsResize = Math.max(bmp.width, bmp.height) > MAX_IMAGE_DIM;
    if (!needsResize && file.size <= 1_500_000) {
      bmp.close();
      return {
        data: arrayBufferToBase64(await file.arrayBuffer()),
        mime: file.type,
      };
    }
    const scale = Math.min(1, MAX_IMAGE_DIM / Math.max(bmp.width, bmp.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bmp.width * scale);
    canvas.height = Math.round(bmp.height * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("no canvas context");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL("image/jpeg", 0.85);
    const note = needsResize
      ? `resized to ${canvas.width}×${canvas.height}`
      : "compressed to jpeg";
    bmp.close();
    return {
      data: dataUrl.slice(dataUrl.indexOf(",") + 1),
      mime: "image/jpeg",
      note,
    };
  } catch {
    // Un-decodable image (e.g. svg): pass original bytes; provider may still handle it.
    return {
      data: arrayBufferToBase64(await file.arrayBuffer()),
      mime: file.type || "image/png",
    };
  }
}

/** Prepares one file in the browser. Returns either a prepared file or skip reason. */
export async function prepareFile(
  file: File,
): Promise<PreparedFile | { skip: true; reason: string }> {
  const kind = kindOf(file);
  if (!kind) {
    return { skip: true, reason: `unsupported type: ${file.name}` };
  }

  if (kind === "image") {
    const { data, mime, note } = await readImage(file);
    return {
      filename: file.name,
      mime,
      kind,
      size: file.size,
      data,
      note,
    };
  }

  if (kind === "pdf") {
    if (file.size > MAX_RAW_BYTES) {
      return {
        skip: true,
        reason: `${file.name}: ${(file.size / 1024 / 1024).toFixed(1)} MB PDF is too large for serverless upload (limit ~3 MB). Self-host or trim it.`,
      };
    }
    return {
      filename: file.name,
      mime: "application/pdf",
      kind,
      size: file.size,
      data: arrayBufferToBase64(await file.arrayBuffer()),
    };
  }

  if (kind === "docx") {
    const mammoth = await import("mammoth");
    const { value } = await mammoth.extractRawText({
      arrayBuffer: await file.arrayBuffer(),
    });
    return {
      filename: file.name,
      mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      kind,
      size: file.size,
      data: value?.trim() ? value : "(no text extracted from docx)",
    };
  }

  // text / csv / json / md
  let text = await file.text();
  if (text.length > 400_000) {
    text = `${text.slice(0, 400_000)}\n\n… (truncated to first 400k chars)`;
  }
  return { filename: file.name, mime: file.type || "text/plain", kind, size: file.size, data: text };
}
