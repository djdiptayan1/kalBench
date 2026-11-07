import type { ResultCell } from "./types";

type CellRow = {
  id: number;
  runId: number;
  itemId: number;
  model: string;
  status: string;
  output: string | null;
  inputTokens: number | null;
  outputTokens: number | null;
  latencyMs: number | null;
  error: string | null;
  updatedAt: Date | string;
};

export function toResultCell(row: CellRow): ResultCell {
  return {
    ...row,
    status: row.status === "error" ? "error" : "ok",
    updatedAt:
      typeof row.updatedAt === "string"
        ? row.updatedAt
        : row.updatedAt.toISOString(),
  };
}
