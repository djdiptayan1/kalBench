import { CONCURRENCY_DEFAULT } from "./models";
import type { GenerateBody, ResultCell } from "./types";

const KEYS_STORAGE = "ai-bench.keys.v2"; // never leaves the browser

export function loadKeys(): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem(KEYS_STORAGE) ?? "{}") as Record<
      string,
      string
    >;
  } catch {
    return {};
  }
}

export function saveKeys(keys: Record<string, string>): void {
  localStorage.setItem(KEYS_STORAGE, JSON.stringify(keys));
}

export function loadCustomBaseURL(): string {
  return localStorage.getItem("ai-bench.customBaseURL") ?? "";
}

export function saveCustomBaseURL(value: string): void {
  localStorage.setItem("ai-bench.customBaseURL", value);
}

/** Runs tasks with a bounded pool of concurrent workers. */
export async function runPool<T>(
  tasks: T[],
  limit: number,
  worker: (task: T) => Promise<void>,
): Promise<void> {
  let index = 0;
  const n = Math.max(1, Math.min(limit, tasks.length));
  await Promise.all(
    Array.from({ length: n }, async () => {
      while (index < tasks.length) {
        const task = tasks[index++];
        await worker(task);
      }
    }),
  );
}

export function cellKey(itemId: number, model: string): string {
  return `${itemId}|${model}`;
}

/** Calls the server route for one (item, model) pair. The route always returns a cell. */
export async function generateCell(
  runId: number,
  itemId: number,
  model: string,
): Promise<(ResultCell | { itemId: number; model: string; status: "error"; error: string })> {
  const body: GenerateBody = {
    runId,
    itemId,
    model,
    keys: loadKeys(),
    baseURL: loadCustomBaseURL() || undefined,
  };
  try {
    const res = await fetch("/api/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const json = (await res.json().catch(() => null)) as {
      cell?: ResultCell;
    } | null;
    if (json?.cell) return json.cell;
    if (res.status === 413) {
      throw new Error("payload too large for serverless body limit");
    }
    throw new Error(`/api/generate failed: HTTP ${res.status}`);
  } catch (err) {
    // Network-level failure: keep the pipeline going with a local-only error cell.
    return {
      itemId,
      model,
      status: "error" as const,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export { CONCURRENCY_DEFAULT };
