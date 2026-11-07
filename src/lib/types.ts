export type ItemKind = "image" | "pdf" | "docx" | "text";

export type RunSummary = {
  id: number;
  name: string;
  prompt: string;
  models: string[];
  createdAt: string;
};

export type RunDetailItem = {
  id: number;
  runId: number;
  filename: string;
  mime: string;
  kind: ItemKind;
  size: number;
};

export type ResultCell = {
  id: number;
  runId: number;
  itemId: number;
  model: string;
  status: "ok" | "error";
  output: string | null;
  inputTokens: number | null;
  outputTokens: number | null;
  latencyMs: number | null;
  error: string | null;
  updatedAt: string;
};

export type RunDetail = {
  run: RunSummary;
  items: RunDetailItem[];
  cells: ResultCell[];
};

// A file prepared in the browser, sent to POST /api/runs.
export type PreparedFile = {
  filename: string;
  mime: string;
  kind: ItemKind;
  size: number;
  data: string; // base64 (image/pdf) or plain text (docx/text)
  note?: string; // e.g. "resized to 2048px"
};

export type GenerateBody = {
  runId: number;
  itemId: number;
  model: string; // "provider:model-id"
  keys?: Record<string, string>; // per-provider API keys from the browser
  baseURL?: string; // only used for provider "custom"
};
