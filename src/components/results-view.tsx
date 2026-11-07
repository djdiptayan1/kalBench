"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { formatBytes } from "@/lib/files";
import { CONCURRENCY_DEFAULT, providerLabel, providerOf, modelIdOf } from "@/lib/models";
import {
  cellKey,
  generateCell,
  runPool,
} from "@/lib/runner";
import type { RunDetail, RunDetailItem, ResultCell } from "@/lib/types";

function statusDot(status: ResultCell["status"] | "missing") {
  if (status === "ok") return <span className="inline-block h-2 w-2 rounded-full bg-emerald-500" />;
  if (status === "error") return <span className="inline-block h-2 w-2 rounded-full bg-red-500" />;
  return <span className="inline-block h-2 w-2 rounded-full bg-neutral-300" />;
}

function buildCellMap(cells: ResultCell[]): Map<string, ResultCell> {
  const m = new Map<string, ResultCell>();
  for (const c of cells) m.set(cellKey(c.itemId, c.model), c);
  return m;
}

export function ResultsView({
  initial,
  autostart,
}: {
  initial: RunDetail;
  autostart: boolean;
}) {
  const run = initial.run;
  const [cellMap, setCellMap] = useState<Map<string, ResultCell>>(() =>
    buildCellMap(initial.cells),
  );
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [openItem, setOpenItem] = useState<number | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const startRef = useRef(false);

  const models = run.models;
  const totals = useMemo(() => {
    const all = initial.items.length * (models.length || 1);
    let ok = 0;
    let error = 0;
    let missing = 0;
    for (const item of initial.items) {
      for (const m of models) {
        const c = cellMap.get(cellKey(item.id, m)) ?? null;
        if (!c || c.status === null) missing++;
        else if (c.status === "ok") ok++;
        else error++;
      }
    }
    return { all, ok, error, missing };
  }, [initial.items, models, cellMap]);

  const refresh = useCallback(async () => {
    try {
      const res = await fetch(`/api/runs/${run.id}`, { cache: "no-store" });
      if (res.ok) {
        const detail = (await res.json()) as RunDetail;
        setCellMap(buildCellMap(detail.cells));
      }
    } catch {
      // ignore transient errors
    }
  }, [run.id]);

  const runCells = useCallback(
    async (mode: "pending" | "all") => {
      if (running) return;
      const tasks: Array<{ item: RunDetailItem; model: string }> = [];
      for (const item of initial.items) {
        for (const m of models) {
          const c = cellMap.get(cellKey(item.id, m)) ?? null;
          const isDone = c?.status === "ok";
          if (mode === "all" || !isDone) {
            if (mode === "pending" && isDone) continue;
            tasks.push({ item, model: m });
          }
        }
      }
      if (!tasks.length) return;
      setRunning(true);
      setProgress({ done: 0, total: tasks.length });
      await runPool(tasks, CONCURRENCY_DEFAULT, async (t) => {
        const res = await generateCell(run.id, t.item.id, t.model);
        if ("cell" in res === false) {
          // local error synthesize — generateCell returns plain object without id
          setCellMap((cur) => {
            const next = new Map(cur);
            next.set(cellKey(t.item.id, t.model), {
              id: -1,
              runId: run.id,
              itemId: t.item.id,
              model: t.model,
              status: "error",
              output: null,
              inputTokens: null,
              outputTokens: null,
              latencyMs: null,
              error: (res as { error?: string }).error ?? "unknown error",
              updatedAt: new Date().toISOString(),
            });
            return next;
          });
        } else {
          const cell = (res as { cell: ResultCell }).cell;
          setCellMap((cur) => {
            const next = new Map(cur);
            next.set(cellKey(cell.itemId, cell.model), cell);
            return next;
          });
        }
        setProgress((p) => ({ ...p, done: p.done + 1 }));
      });
      setRunning(false);
      await refresh();
    },
    [initial.items, models, cellMap, run.id, running, refresh],
  );

  // ?autostart=1 — run pending cells once on mount.
  useEffect(() => {
    if (startRef.current) return;
    startRef.current = true;
    if (autostart && !running) {
      void runCells("pending");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function exportCsv() {
    const esc = (v: string | number | null | undefined) =>
      `"${String(v ?? "").replace(/"/g, '""')}"`;
    const lines = ["filename,model,kind,status,input_tokens,output_tokens,latency_ms,error,output"];
    for (const item of initial.items) {
      for (const m of models) {
        const c = cellMap.get(cellKey(item.id, m));
        lines.push(
          [
            item.filename,
            m,
            item.kind,
            c?.status ?? "missing",
            c?.inputTokens ?? "",
            c?.outputTokens ?? "",
            c?.latencyMs ?? "",
            c?.error ?? "",
            c?.output ?? "",
          ]
            .map(esc)
            .join(","),
        );
      }
    }
    const blob = new Blob(["\uFEFF" + lines.join("\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${run.name.replace(/[^\w-]+/g, "-").toLowerCase()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const openItemData = initial.items.find((i) => i.id === openItem) ?? null;

  return (
    <div className="mt-6">
      <div className="flex flex-wrap items-baseline gap-3">
        <h1 className="text-lg font-semibold tracking-tight">{run.name}</h1>
        <span className="text-xs text-neutral-400">
          {initial.items.length} files · {models.length} models ·{" "}
          <span className="text-emerald-600">{totals.ok} ok</span> ·{" "}
          <span className="text-red-500">{totals.error} error</span> ·{" "}
          <span className="text-neutral-500">{totals.missing} missing</span>
        </span>
      </div>
      <div className="mt-1 flex gap-4 text-xs text-neutral-500">
        {running && (
          <span className="rounded-full bg-neutral-900 px-2 py-0.5 text-white">
            running {progress.done}/{progress.total} (concurrency {CONCURRENCY_DEFAULT})
          </span>
        )}
      </div>

      <div className="mt-4 overflow-x-auto rounded-xl border border-neutral-200 bg-white shadow-sm">
        <table className="w-full border-collapse text-xs">
          <thead>
            <tr className="border-b border-neutral-200 bg-neutral-50">
              <th className="sticky left-0 z-10 min-w-52 bg-neutral-50 px-3 py-2 text-left font-medium text-neutral-500">
                file
              </th>
              {models.map((m) => (
                <th key={m} className="min-w-64 border-l border-neutral-200 px-3 py-2 text-left">
                  <div className="text-[11px] font-medium text-neutral-500">{providerLabel(providerOf(m))}</div>
                  <div className="font-mono text-[11px] text-neutral-800">{modelIdOf(m)}</div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {initial.items.map((item) => (
              <tr key={item.id} className="border-b border-neutral-100 last:border-0">
                <td className="sticky left-0 z-10 bg-white px-3 py-2">
                  <div className="flex items-center gap-1.5">
                    <span className="rounded bg-neutral-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-neutral-500">
                      {item.kind}
                    </span>
                    <span className="truncate font-medium text-neutral-800" title={item.filename}>
                      {item.filename}
                    </span>
                    <span className="whitespace-nowrap text-[10px] text-neutral-400">
                      {formatBytes(item.size)}
                    </span>
                  </div>
                </td>
                {models.map((m) => {
                  const c = cellMap.get(cellKey(item.id, m)) ?? null;
                  return (
                    <td key={m} className="border-l border-neutral-100 align-top p-1.5">
                      <button
                        type="button"
                        onClick={() => setOpenItem(item.id)}
                        className="group block h-full w-full rounded-md p-2 text-left hover:bg-neutral-50"
                      >
                        <div className="flex items-center gap-1.5">
                          {statusDot(c?.status ?? "missing")}
                          {c && (
                            <span className="text-[10px] tabular-nums text-neutral-400">
                              {c.latencyMs != null ? `${(c.latencyMs / 1000).toFixed(1)}s` : ""}
                              {c.inputTokens != null ? ` · ${c.inputTokens}→${c.outputTokens}` : ""}
                            </span>
                          )}
                        </div>
                        <div className="mt-1 max-h-20 overflow-hidden text-[11px] leading-4 text-neutral-700 [display:-webkit-box] [-webkit-line-clamp:4] [-webkit-box-orient:vertical]">
                          {c?.status === "error" ? (
                            <span className="text-red-500">{c.error}</span>
                          ) : (
                            c?.output ?? <span className="text-neutral-300">—</span>
                          )}
                        </div>
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
        <button
          type="button"
          onClick={() => void runCells("pending")}
          disabled={running}
          className="rounded-lg bg-neutral-900 px-3 py-1.5 text-white hover:bg-neutral-700 disabled:bg-neutral-300"
        >
          Run remaining ({totals.ok + totals.error === 0 ? totals.all : totals.missing + totals.error > 0 ? totals.missing + totals.error : totals.missing})
        </button>
        <button
          type="button"
          onClick={() => void runCells("all")}
          disabled={running}
          className="rounded-lg border border-neutral-300 px-3 py-1.5 hover:border-neutral-900 disabled:opacity-40"
        >
          Rerun all
        </button>
        <button
          type="button"
          onClick={() => void refresh()}
          className="rounded-lg border border-neutral-300 px-3 py-1.5 hover:border-neutral-900"
        >
          Refresh
        </button>
        <button
          type="button"
          onClick={exportCsv}
          className="rounded-lg border border-neutral-300 px-3 py-1.5 hover:border-neutral-900"
        >
          Export CSV
        </button>
        <span className="text-[11px] text-neutral-400">
          cell shows output preview — click any cell to open all models for that file side by side
        </span>
      </div>

      {openItemData && (
        <ItemModal
          item={openItemData}
          models={models}
          cells={cellMap}
          prompt={run.prompt}
          onClose={() => setOpenItem(null)}
          onCopy={(key, text) => {
            void navigator.clipboard.writeText(text);
            setCopied(key);
          }}
          copied={copied}
        />
      )}
    </div>
  );
}

function ItemModal({
  item,
  models,
  cells,
  prompt,
  onClose,
  onCopy,
  copied,
}: {
  item: RunDetailItem;
  models: string[];
  cells: Map<string, ResultCell>;
  prompt: string;
  onClose: () => void;
  onCopy: (key: string, text: string) => void;
  copied: string | null;
}) {
  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-black/50 p-4 md:p-8"
      onClick={onClose}
    >
      <div
        className="mx-auto flex max-w-6xl flex-1 flex-col overflow-hidden rounded-xl bg-white shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-baseline gap-3 border-b border-neutral-200 px-5 py-3">
          <span className="font-medium text-neutral-900">{item.filename}</span>
          <span className="rounded bg-neutral-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-neutral-500">
            {item.kind}
          </span>
          <span className="hidden flex-1 truncate text-xs text-neutral-400 sm:block" title={prompt}>
            “{prompt.slice(0, 120)}{prompt.length > 120 ? "…" : ""}”
          </span>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-neutral-200 px-2 py-0.5 text-xs hover:border-neutral-900"
          >
            esc/close
          </button>
        </div>
        <div
          className="grid flex-1 auto-rows-max gap-3 overflow-y-auto p-4"
          style={{ gridTemplateColumns: `repeat(${models.length}, minmax(280px, 1fr))` }}
        >
          {models.map((m) => {
            const c = cells.get(cellKey(item.id, m)) ?? null;
            const key = cellKey(item.id, m);
            return (
              <div
                key={m}
                className="flex max-h-[calc(100vh-12rem)] flex-col rounded-lg border border-neutral-200 p-3"
              >
                <div className="mb-2 flex items-center gap-2">
                  {statusDot(c?.status ?? "missing")}
                  <span className="text-[11px] font-medium text-neutral-500">
                    {providerLabel(providerOf(m))}
                  </span>
                  <span className="truncate font-mono text-[11px] text-neutral-800" title={m}>
                    {modelIdOf(m)}
                  </span>
                  {c && c.latencyMs != null && (
                    <span className="ml-auto text-[10px] tabular-nums text-neutral-400">
                      {(c.latencyMs / 1000).toFixed(1)}s
                      {c.inputTokens != null ? ` · ${c.inputTokens}→${c.outputTokens}` : ""}
                    </span>
                  )}
                </div>
                <div className="flex-1 overflow-y-auto whitespace-pre-wrap rounded bg-neutral-50 p-3 text-[11px] leading-4 text-neutral-800">
                  {c?.status === "error" ? (
                    <span className="text-red-500">{c.error}</span>
                  ) : (
                    c?.output ?? <span className="text-neutral-300">— not run yet</span>
                  )}
                </div>
                {c?.output && (
                  <button
                    type="button"
                    onClick={() => onCopy(key, c.output ?? "")}
                    className="mt-2 self-start rounded border border-neutral-200 px-2 py-0.5 text-[10px] text-neutral-500 hover:border-neutral-900"
                  >
                    {copied === key ? "copied ✓" : "copy"}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
