"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { DatasetPreview } from "@/components/dataset-preview";
import {
  AlertIcon,
  BenchMark,
  CheckIcon,
  DownloadIcon,
  FileIcon,
  KeyIcon,
  PlusIcon,
  StopIcon,
  UploadIcon,
  XIcon,
} from "@/components/icons";
import { KindChip } from "@/components/kind";
import { ModelPicker } from "@/components/model-picker";
import { ProvidersModal } from "@/components/providers-modal";
import { ResultsSection } from "@/components/results";
import { Button, Chip, ProgressBar, buttonClass, cn } from "@/components/ui";
import { formatDelta, toneFor, TONE_PILL } from "@/lib/delta";
import {
  costOf,
  estimateRun,
  formatCost,
  formatMarks,
  modelKey,
  providerMeta,
  resultKey,
} from "@/lib/providers";
import { SAMPLE_ROWS } from "@/lib/sample";
import type {
  CaseRow,
  Dataset,
  GradeCell,
  ModelInfo,
  ProviderId,
  ProvidersState,
} from "@/lib/types";

const PROVIDERS_KEY = "qa-bench.providers.v1";
const MODELS_KEY = "qa-bench.models.v1";
const DATASET_KEY = "qa-bench.dataset.v1";
const RESULTS_KEY = "qa-bench.results.v1";
const CONCURRENCY = 4;

type ParseResponse = {
  name?: string;
  rows?: CaseRow[];
  warnings?: string[];
  error?: string;
};

async function pool<T>(items: T[], limit: number, worker: (item: T) => Promise<void>): Promise<void> {
  let index = 0;
  const size = Math.max(1, Math.min(limit, items.length));
  await Promise.all(
    Array.from({ length: size }, async () => {
      while (index < items.length) {
        const current = index;
        index += 1;
        await worker(items[current]);
      }
    }),
  );
}

function errorCell(message: string): GradeCell {
  return {
    status: "error",
    marks: null,
    criteria: [],
    checks: [],
    reason: null,
    latencyMs: 0,
    inputTokens: null,
    outputTokens: null,
    costUsd: null,
    error: message,
  };
}

function duration(seconds: number): string {
  if (seconds < 60) return `~${Math.max(1, Math.round(seconds))}s`;
  const minutes = Math.floor(seconds / 60);
  const rest = Math.round(seconds % 60);
  return `~${minutes}m${rest ? ` ${rest}s` : ""}`;
}

const SPECIMEN = [
  { id: "CORR-A1", kind: "subjective" as const, author: 6, max: 6, marks: [6, 5] },
  { id: "STUDY-A1", kind: "file_upload" as const, author: 31, max: 40, marks: [29, 33] },
  { id: "TWOSUM-A1", kind: "programming_sf" as const, author: 24, max: 30, marks: [24, 21] },
];

export default function Bench() {
  const [providers, setProviders] = useState<ProvidersState>({});
  const [models, setModels] = useState<ModelInfo[]>([]);
  const [hydrated, setHydrated] = useState(false);

  const [dataset, setDataset] = useState<Dataset | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busyFile, setBusyFile] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [showPreview, setShowPreview] = useState(false);

  const [providersOpen, setProvidersOpen] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);

  const [results, setResults] = useState<Record<string, GradeCell>>({});
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState({ total: 0, done: 0, ok: 0, error: 0 });
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [lastRun, setLastRun] = useState<{ ok: number; error: number; seconds: number } | null>(null);
  const [exporting, setExporting] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [storageNote, setStorageNote] = useState(false);
  const [confirmRerun, setConfirmRerun] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);

  const stopRef = useRef(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  /* ---------------------------------------------------------------------- */
  /* Local persistence: a paid run must survive a reload.                    */
  /* ---------------------------------------------------------------------- */

  useEffect(() => {
    try {
      const storedProviders = JSON.parse(localStorage.getItem(PROVIDERS_KEY) ?? "{}") as ProvidersState;
      if (storedProviders && typeof storedProviders === "object") setProviders(storedProviders);

      const storedModels = JSON.parse(localStorage.getItem(MODELS_KEY) ?? "[]") as ModelInfo[];
      if (Array.isArray(storedModels)) {
        setModels(
          storedModels.filter((m) => m && typeof m.id === "string" && typeof m.provider === "string"),
        );
      }

      const storedDataset = JSON.parse(localStorage.getItem(DATASET_KEY) ?? "null") as Dataset | null;
      if (storedDataset && Array.isArray(storedDataset.rows) && storedDataset.rows.length) {
        setDataset(storedDataset);
      }

      const storedResults = JSON.parse(localStorage.getItem(RESULTS_KEY) ?? "{}") as Record<
        string,
        GradeCell
      >;
      if (storedResults && typeof storedResults === "object" && !Array.isArray(storedResults)) {
        setResults(storedResults);
      }
    } catch {
      // Malformed local state is ignored; the tool still works from scratch.
    }
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(PROVIDERS_KEY, JSON.stringify(providers));
    } catch {
      /* private mode */
    }
  }, [providers, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(MODELS_KEY, JSON.stringify(models));
    } catch {
      /* private mode */
    }
  }, [models, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    try {
      if (dataset) localStorage.setItem(DATASET_KEY, JSON.stringify(dataset));
      else localStorage.removeItem(DATASET_KEY);
    } catch {
      /* private mode */
    }
  }, [dataset, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    const id = window.setTimeout(() => {
      try {
        if (Object.keys(results).length) localStorage.setItem(RESULTS_KEY, JSON.stringify(results));
        else localStorage.removeItem(RESULTS_KEY);
      } catch {
        // Over quota: retry without raw model output, then tell the user.
        try {
          const slim = Object.fromEntries(
            Object.entries(results).map(([key, cell]) => [key, { ...cell, raw: null }]),
          );
          localStorage.setItem(RESULTS_KEY, JSON.stringify(slim));
        } catch {
          setStorageNote(true);
        }
      }
    }, 400);
    return () => window.clearTimeout(id);
  }, [results, hydrated]);

  useEffect(() => {
    if (!running) return;
    const handler = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [running]);

  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(id);
  }, [running]);

  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(null), 3000);
    return () => window.clearTimeout(id);
  }, [toast]);

  useEffect(() => {
    if (!confirmRerun && !confirmClear) return;
    const id = window.setTimeout(() => {
      setConfirmRerun(false);
      setConfirmClear(false);
    }, 5000);
    return () => window.clearTimeout(id);
  }, [confirmRerun, confirmClear]);

  /* ---------------------------------------------------------------------- */
  /* Derived state                                                          */
  /* ---------------------------------------------------------------------- */

  const stats = useMemo(() => {
    if (!dataset) return null;
    return {
      questions: new Set(dataset.rows.map((r) => r.questionId)).size,
      candidates: new Set(dataset.rows.map((r) => r.candidateId)).size,
      withAuthor: dataset.rows.filter((r) => r.authorMarks !== null).length,
      kinds: new Set(dataset.rows.map((r) => r.kind)).size,
    };
  }, [dataset]);

  const providerCount = Object.values(providers).filter((cfg) => cfg?.apiKey.trim()).length;

  const missingKeys = useMemo(
    () =>
      Array.from(
        new Set(
          models
            .filter(
              (m) =>
                m.provider !== "openrouter" &&
                !providers[m.provider]?.apiKey.trim(),
            )
            .map((m) => m.provider),
        ),
      ),
    [models, providers],
  );

  const doneCount = Object.keys(results).length;
  const okCount = Object.values(results).filter((c) => c.status === "ok").length;
  const errorCount = Object.values(results).filter((c) => c.status === "error").length;

  const pendingCount = useMemo(() => {
    if (!dataset || !models.length) return 0;
    let count = 0;
    for (const row of dataset.rows) {
      for (const model of models) {
        const cell = results[resultKey(row.row, model)];
        if (!cell || cell.status === "error") count += 1;
      }
    }
    return count;
  }, [dataset, models, results]);

  const pendingEstimate = useMemo(() => {
    if (!dataset || !models.length) return null;
    return estimateRun(dataset.rows, models, CONCURRENCY, (row) =>
      models.some((model) => {
        const cell = results[resultKey(row.row, model)];
        return !cell || cell.status === "error";
      }),
    );
  }, [dataset, models, results]);

  const elapsed = startedAt ? Math.max(0, Math.floor((now - startedAt) / 1000)) : 0;
  const blocked = missingKeys.length > 0;

  /* ---------------------------------------------------------------------- */
  /* Actions                                                                */
  /* ---------------------------------------------------------------------- */

  function openFilePicker() {
    fileInputRef.current?.click();
  }

  async function loadFile(file: File) {
    setBusyFile(true);
    setError(null);
    try {
      const form = new FormData();
      form.append("file", file);
      const res = await fetch("/api/parse", { method: "POST", body: form });
      const json = (await res.json()) as ParseResponse;
      if (!res.ok) throw new Error(json.error ?? `Could not read that file (HTTP ${res.status}).`);
      const rows = json.rows ?? [];
      if (!rows.length) throw new Error("No usable rows found.");
      setDataset({ name: json.name ?? file.name, rows });
      setWarnings(json.warnings ?? []);
      setResults({});
      setLastRun(null);
      setConfirmRerun(false);
      setShowPreview(true);
      setToast(`Loaded ${rows.length} case${rows.length === 1 ? "" : "s"}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not read that file.");
    } finally {
      setBusyFile(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  function loadSample() {
    setDataset({ name: "Sample dataset", rows: SAMPLE_ROWS });
    setWarnings([]);
    setError(null);
    setResults({});
    setLastRun(null);
    setConfirmRerun(false);
    setShowPreview(true);
    setToast("Sample dataset loaded");
  }

  function clearDataset() {
    if (!confirmClear) {
      setConfirmClear(true);
      return;
    }
    setDataset(null);
    setResults({});
    setWarnings([]);
    setError(null);
    setLastRun(null);
    setConfirmClear(false);
    setConfirmRerun(false);
    setToast("Dataset cleared");
  }

  function saveProviders(next: ProvidersState) {
    setProviders(next);
    setProvidersOpen(false);
    setToast("Provider settings saved");
  }

  function removeModel(model: ModelInfo) {
    setModels((prev) => prev.filter((m) => modelKey(m) !== modelKey(model)));
  }

  async function gradeTask(row: CaseRow, model: ModelInfo): Promise<GradeCell> {
    const cfg = providers[model.provider];
    let cell: GradeCell;
    try {
      const res = await fetch("/api/grade", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider: model.provider,
          apiKey: cfg?.apiKey ?? "",
          baseURL: cfg?.baseURL ?? "",
          model: model.id,
          input: row,
        }),
      });
      const json = (await res.json()) as { cell?: GradeCell; error?: string };
      if (!res.ok) throw new Error(json.error ?? `HTTP ${res.status}`);
      if (!json.cell) throw new Error("The grader returned an empty response.");
      cell = json.cell;
    } catch (err) {
      cell = errorCell(err instanceof Error ? err.message : "The grading call failed.");
    }

    if (cell.inputTokens != null || cell.outputTokens != null || cell.costUsd != null) {
      return {
        ...cell,
        costUsd: cell.costUsd ?? costOf(cell.inputTokens, cell.outputTokens, model.inputPrice, model.outputPrice),
      };
    }
    return cell;
  }

  async function run(mode: "missing" | "all") {
    if (!dataset || !models.length || running) return;

    const tasks: { row: CaseRow; model: ModelInfo; key: string }[] = [];
    for (const row of dataset.rows) {
      for (const model of models) {
        const key = resultKey(row.row, model);
        if (mode === "missing") {
          const cell = results[key];
          if (cell && cell.status === "ok") continue;
        }
        tasks.push({ row, model, key });
      }
    }
    if (!tasks.length) return;

    const t0 = Date.now();
    stopRef.current = false;
    setConfirmRerun(false);
    setRunning(true);
    setStartedAt(t0);
    setNow(t0);
    setLastRun(null);
    setProgress({ total: tasks.length, done: 0, ok: 0, error: 0 });

    let ok = 0;
    let failed = 0;

    await pool(tasks, CONCURRENCY, async (task) => {
      if (stopRef.current) return;
      const cell = await gradeTask(task.row, task.model);
      if (cell.status === "ok") ok += 1;
      else failed += 1;
      setResults((prev) => ({ ...prev, [task.key]: cell }));
      setProgress((prev) => ({ ...prev, done: prev.done + 1, ok, error: failed }));
    });

    setRunning(false);
    setStartedAt(null);
    setLastRun({ ok, error: failed, seconds: (Date.now() - t0) / 1000 });
    if (stopRef.current) setToast("Stopped — finished cells are kept");
    else if (failed) setToast(`${ok} graded · ${failed} failed — retry from a failed cell`);
    else setToast(`${ok} grading${ok === 1 ? "" : "s"} complete`);
  }

  async function retryCell(row: CaseRow, model: ModelInfo) {
    const key = resultKey(row.row, model);
    const cell = await gradeTask(row, model);
    setResults((prev) => ({ ...prev, [key]: cell }));
    setToast(
      cell.status === "ok"
        ? `Regraded ${row.caseId} with ${model.label}`
        : `Retry failed: ${cell.error ?? "unknown error"}`,
    );
  }

  async function exportXlsx() {
    if (!dataset || !models.length) return;
    setExporting(true);
    try {
      const res = await fetch("/api/export", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rows: dataset.rows, models, results }),
      });
      if (!res.ok) {
        const json = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(json?.error ?? `Export failed (HTTP ${res.status}).`);
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `kalBench-${new Date().toISOString().slice(0, 10)}.xlsx`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
      setToast("Results exported");
    } catch (err) {
      setToast(err instanceof Error ? err.message : "Export failed");
    } finally {
      setExporting(false);
    }
  }

  /* ---------------------------------------------------------------------- */
  /* Render                                                                 */
  /* ---------------------------------------------------------------------- */

  return (
    <div className="min-h-screen">
      <header className="translucent sticky top-0 z-30 border-b border-line bg-bg/85 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-[1440px] items-center gap-3 px-4 sm:px-6 lg:px-8">
          <span className="flex items-center gap-2.5">
            <BenchMark size={22} className="text-harbor" />
            <span className="text-[14px] font-semibold tracking-[-0.01em]">kalBench</span>
          </span>
          <span className="hidden h-4 w-px bg-line-strong sm:block" aria-hidden />
          <span className="hidden text-[12.5px] text-ink-mute sm:block">Grading benchmark</span>
          {dataset ? (
            <span
              className="ml-1 hidden max-w-[260px] truncate rounded-[6px] bg-panel px-2 py-0.5 text-[12px] text-ink-soft md:inline"
              title={dataset.name}
            >
              {dataset.name}
            </span>
          ) : null}

          <div className="ml-auto flex items-center gap-1.5">
            <a
              href="/api/template"
              download
              className={buttonClass("ghost", "sm", "hidden sm:inline-flex")}
            >
              <DownloadIcon size={14} />
              Template
            </a>
            <Button size="sm" variant="secondary" onClick={() => setProvidersOpen(true)}>
              <KeyIcon size={14} />
              Providers
              <span
                className={cn(
                  "ml-0.5 rounded-[4px] px-1 text-[11px] tabular-nums",
                  providerCount ? "bg-match-soft text-match" : "bg-panel text-ink-mute",
                )}
                title={`${providerCount} provider${providerCount === 1 ? "" : "s"} with a key`}
              >
                {providerCount}
              </span>
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1440px] px-4 pb-16 pt-6 sm:px-6 sm:pt-8 lg:px-8">
        <input
          ref={fileInputRef}
          type="file"
          accept=".xlsx,.xlsm,.csv,.json"
          className="hidden"
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) void loadFile(file);
          }}
        />

        {!dataset ? (
          <div className="mx-auto max-w-[1120px]">
            <div className="grid items-start gap-10 pt-2 lg:grid-cols-[minmax(0,1fr)_minmax(0,440px)] lg:gap-14 lg:pt-8">
              <div>
                <p className="text-[13px] text-ink-mute">
                  Grading benchmark for the assessment QA team.
                </p>
                <h1 className="mt-2 max-w-[16ch] text-[30px] leading-[1.12] font-semibold tracking-[-0.025em] sm:text-[34px]">
                  Compare AI marks with your marks.
                </h1>
                <p className="mt-3.5 max-w-[56ch] text-[14px] leading-[1.65] text-ink-soft">
                  Load the cases you already graded — question, rubric, checks, reference answer and
                  your own mark. Every model grades the same answers, so agreement, reasons, speed
                  and cost sit side by side.
                </p>

                <div
                  onDragOver={(event) => {
                    event.preventDefault();
                    setDragging(true);
                  }}
                  onDragLeave={() => setDragging(false)}
                  onDrop={(event) => {
                    event.preventDefault();
                    setDragging(false);
                    const file = event.dataTransfer.files?.[0];
                    if (file) void loadFile(file);
                  }}
                  className={cn(
                    "mt-7 rounded-card border border-dashed px-4 py-4 transition-colors duration-150",
                    dragging
                      ? "border-harbor bg-harbor-soft/60"
                      : "border-line-strong bg-panel/60",
                  )}
                >
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-[9px] border border-line bg-bg text-ink-mute">
                      <UploadIcon size={17} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-[13px] font-medium">
                        {busyFile ? "Reading the file…" : "Drop an XLSX, CSV or JSON dataset"}
                      </p>
                      <p className="mt-0.5 text-[12px] text-ink-mute">
                        One row per candidate answer. Extra columns are ignored.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Button variant="primary" size="sm" onClick={openFilePicker} busy={busyFile}>
                        Choose file
                      </Button>
                      <Button size="sm" variant="ghost" onClick={loadSample} disabled={busyFile}>
                        Use sample
                      </Button>
                    </div>
                  </div>
                </div>

                {error ? (
                  <div
                    role="alert"
                    className="mt-3 flex items-start gap-2 rounded-[10px] border border-off/20 bg-off-soft px-3 py-2.5 text-[12.5px] text-off"
                  >
                    <AlertIcon size={15} className="mt-0.5 shrink-0" />
                    <span>{error}</span>
                  </div>
                ) : null}

                <p className="mt-3 text-[12px] leading-5 text-ink-mute">
                  First time?{" "}
                  <a
                    href="/api/template"
                    download
                    className="font-medium text-harbor underline-offset-2 hover:underline"
                  >
                    Download the XLSX template
                  </a>{" "}
                  — 13 columns, five worked examples, and a second sheet that explains each one.
                </p>

                <ol className="mt-9 grid gap-x-8 gap-y-5 border-t border-line pt-5 sm:grid-cols-3">
                  {[
                    {
                      title: "Dataset",
                      body: "Your cases, with the rubric split into weighted criteria and checks where you have them.",
                    },
                    {
                      title: "Models",
                      body: "Add OpenAI, Gemini, OpenRouter or KeyProxy keys once, then pick any models.",
                    },
                    {
                      title: "Comparison",
                      body: "Error as a share of marks, exact match, bias, p95 latency, tokens and cost.",
                    },
                  ].map((step, index) => (
                    <li key={step.title}>
                      <div className="flex items-baseline gap-2">
                        <span className="font-mono text-[11px] text-ink-mute">0{index + 1}</span>
                        <span className="text-[13px] font-medium">{step.title}</span>
                      </div>
                      <p className="mt-1 text-[12.5px] leading-[1.6] text-ink-soft">{step.body}</p>
                    </li>
                  ))}
                </ol>
              </div>

              <div className="lg:sticky lg:top-24">
                <div className="overflow-hidden rounded-card border border-line bg-bg shadow-[0_1px_2px_rgb(23_33_40/0.04)]">
                  <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
                    <span className="text-[12.5px] font-medium">Marks, side by side</span>
                    <span className="text-[11.5px] text-ink-mute">what you get</span>
                  </div>
                  <div className="px-4">
                    <div className="flex items-center gap-3 border-b border-line py-1.5 text-[11px] text-ink-mute">
                      <span className="flex-1">Case</span>
                      <span className="w-12 text-right">Author</span>
                      <span className="w-16 text-right">Haiku</span>
                      <span className="w-16 text-right">Sonnet</span>
                    </div>
                    {SPECIMEN.map((item) => (
                      <div
                        key={item.id}
                        className="flex items-center gap-3 border-b border-line py-2.5 last:border-0"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="truncate font-mono text-[11.5px] text-ink-soft">
                            {item.id}
                          </div>
                          <KindChip kind={item.kind} className="mt-1" />
                        </div>
                        <div className="w-12 text-right">
                          <span className="tnum text-[13px] font-medium">
                            {item.author}
                          </span>
                          <span className="text-[11px] text-ink-mute">/{item.max}</span>
                        </div>
                        {item.marks.map((marks, index) => {
                          const tone = toneFor(marks - item.author, item.max);
                          return (
                            <div
                              key={index}
                              className="flex w-16 items-center justify-end gap-1"
                            >
                              <span className="tnum text-[13px] font-medium">{marks}</span>
                              <span
                                className={cn(
                                  "rounded-[4px] px-1 py-0.5 text-[10.5px] font-medium tabular-nums",
                                  TONE_PILL[tone],
                                )}
                              >
                                {formatDelta(marks - item.author)}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    ))}
                  </div>
                  <div className="border-t border-line bg-panel/60 px-4 py-3 text-[12px] leading-[1.6] text-ink-soft">
                    Tone follows the gap as a share of the question&apos;s marks. One mark off a
                    40-mark rubric is not the same as one mark off a 5-mark video.
                  </div>
                </div>
                <p className="mt-3 px-1 text-[11.5px] leading-[1.6] text-ink-mute">
                  Keys stay in this browser. Datasets are parsed by this app&apos;s own route and
                  graded answers go only to the provider you pick.
                </p>
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-3.5">
            {/* Dataset bar ------------------------------------------------- */}
            <section
              aria-label="Dataset"
              className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-card border border-line bg-panel/50 px-3.5 py-3"
            >
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-[8px] border border-line bg-bg text-ink-mute">
                <FileIcon size={15} />
              </span>
              <div className="min-w-0">
                <h1 className="max-w-[46ch] truncate text-[13.5px] font-medium" title={dataset.name}>
                  {dataset.name}
                </h1>
                <p className="mt-0.5 text-[12px] text-ink-mute">
                  {dataset.rows.length} case{dataset.rows.length === 1 ? "" : "s"} ·{" "}
                  {stats?.questions ?? 0} question{(stats?.questions ?? 0) === 1 ? "" : "s"} ·{" "}
                  {stats?.candidates ?? 0} candidate{(stats?.candidates ?? 0) === 1 ? "" : "s"} ·{" "}
                  {stats?.withAuthor ?? 0} with author marks
                  {stats?.kinds ? ` · ${stats.kinds} type${stats.kinds === 1 ? "" : "s"}` : ""}
                </p>
              </div>
              <div className="ml-auto flex flex-wrap items-center gap-1">
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setShowPreview((value) => !value)}
                  aria-expanded={showPreview}
                >
                  {showPreview ? "Hide cases" : "Show cases"}
                </Button>
                <Button size="sm" variant="secondary" onClick={openFilePicker} busy={busyFile}>
                  Replace
                </Button>
                <Button
                  size="sm"
                  variant={confirmClear ? "danger" : "ghost"}
                  onClick={clearDataset}
                  disabled={running}
                  title={confirmClear ? "Click again to discard the dataset and all gradings" : undefined}
                >
                  {confirmClear ? "Discard everything?" : "Clear"}
                </Button>
              </div>
            </section>

            {showPreview ? <DatasetPreview rows={dataset.rows} /> : null}

            {warnings.length ? (
              <div className="rounded-[10px] border border-near/25 bg-near-soft px-3.5 py-2.5">
                <div className="flex items-start gap-2">
                  <AlertIcon size={15} className="mt-0.5 shrink-0 text-near" />
                  <div className="min-w-0 flex-1">
                    <p className="text-[12.5px] font-medium text-near">Dataset notes</p>
                    <ul className="mt-1 space-y-0.5 text-[12px] leading-[1.55] text-ink-soft">
                      {warnings.map((warning) => (
                        <li key={warning}>{warning}</li>
                      ))}
                    </ul>
                  </div>
                  <button
                    type="button"
                    onClick={() => setWarnings([])}
                    className="rounded-[6px] p-1 text-ink-mute transition-colors hover:bg-bg/60 hover:text-ink"
                    aria-label="Dismiss dataset notes"
                  >
                    <XIcon size={14} />
                  </button>
                </div>
              </div>
            ) : null}

            {error ? (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-[10px] border border-off/20 bg-off-soft px-3 py-2.5 text-[12.5px] text-off"
              >
                <AlertIcon size={15} className="mt-0.5 shrink-0" />
                <span>{error}</span>
              </div>
            ) : null}

            {/* Control deck ------------------------------------------------ */}
            <section
              aria-label="Run the benchmark"
              className="rounded-card border border-line bg-bg shadow-[0_1px_2px_rgb(23_33_40/0.04)]"
            >
              <div className="flex flex-wrap items-center gap-2 px-3.5 py-3">
                <h2 className="mr-1 text-[12.5px] font-medium text-ink-soft">Models</h2>
                {models.map((model) => (
                  <span
                    key={modelKey(model)}
                    className="inline-flex max-w-full items-center gap-1.5 rounded-[7px] border border-line bg-panel py-1 pl-2 pr-1 text-[12px]"
                  >
                    <span className="shrink-0 text-ink-mute">
                      {providerMeta(model.provider).short}
                    </span>
                    <span className="max-w-[190px] truncate text-ink" title={model.label}>
                      {model.label}
                    </span>
                    <button
                      type="button"
                      onClick={() => removeModel(model)}
                      className="grid h-5 w-5 shrink-0 place-items-center rounded-[5px] text-ink-mute transition-colors hover:bg-bg hover:text-ink"
                      aria-label={`Remove ${model.label} from this run`}
                    >
                      <XIcon size={12} />
                    </button>
                  </span>
                ))}
                <button
                  type="button"
                  onClick={() => setPickerOpen(true)}
                  className="inline-flex items-center gap-1 rounded-[7px] border border-dashed border-line-strong px-2 py-1 text-[12px] font-medium text-ink-soft transition-colors hover:border-harbor hover:bg-harbor-tint hover:text-harbor-deep"
                >
                  <PlusIcon size={13} />
                  {models.length ? "Add models" : "Pick models"}
                </button>
                {!models.length ? (
                  <span className="text-[12px] text-ink-mute">
                    Each selected model grades every case.
                  </span>
                ) : null}
              </div>

              <div className="flex flex-wrap items-center gap-x-4 gap-y-2.5 border-t border-line px-3.5 py-3">
                <div className="min-w-0">
                  <p className="text-[13px]">
                    {pendingCount > 0 ? (
                      <>
                        <span className="font-medium tabular-nums">{pendingCount}</span> grading
                        {pendingCount === 1 ? "" : "s"} to run
                      </>
                    ) : (
                      <span className="font-medium text-match">All gradings complete</span>
                    )}
                    <span className="text-ink-mute">
                      {" "}
                      · {dataset.rows.length} case{dataset.rows.length === 1 ? "" : "s"} ×{" "}
                      {models.length} model{models.length === 1 ? "" : "s"}
                    </span>
                  </p>
                  <p className="mt-0.5 text-[12px] text-ink-mute">
                    {pendingEstimate && models.length ? (
                      <>
                        ≈ {pendingEstimate.costUsd === null ? "unknown cost" : formatCost(pendingEstimate.costUsd)}
                        {pendingEstimate.unpriced
                          ? ` + ${pendingEstimate.unpriced} unpriced`
                          : ""}{" "}
                        · {duration(pendingEstimate.seconds)} · concurrency {CONCURRENCY}
                      </>
                    ) : (
                      <>Pick at least one model to see a cost and time estimate.</>
                    )}
                  </p>
                </div>

                <div className="ml-auto flex flex-wrap items-center gap-1.5">
                  {running ? (
                    <>
                      <Button variant="danger" onClick={() => {
                        stopRef.current = true;
                      }}>
                        <StopIcon size={13} />
                        Stop
                      </Button>
                    </>
                  ) : (
                    <>
                      {pendingCount === 0 && doneCount > 0 ? (
                        <>
                          <span className="inline-flex items-center gap-1 text-[12px] text-match">
                            <CheckIcon size={13} />
                            {okCount} cell{okCount === 1 ? "" : "s"} stored
                          </span>
                          {confirmRerun ? (
                            <>
                              <Button variant="ghost" onClick={() => setConfirmRerun(false)}>
                                Cancel
                              </Button>
                              <Button variant="danger" onClick={() => void run("all")}>
                                Overwrite {doneCount} gradings
                              </Button>
                            </>
                          ) : (
                            <Button variant="secondary" onClick={() => setConfirmRerun(true)}>
                              Re-run all
                            </Button>
                          )}
                        </>
                      ) : (
                        <>
                          <Button
                            variant="primary"
                            onClick={() => void run("missing")}
                            disabled={!models.length || pendingCount === 0 || blocked}
                          >
                            {doneCount === 0
                              ? `Run ${dataset.rows.length * models.length} gradings`
                              : `Run remaining (${pendingCount})`}
                          </Button>
                          {doneCount > 0 ? (
                            <Button
                              variant="ghost"
                              onClick={() => setConfirmRerun(true)}
                              disabled={!models.length || blocked}
                            >
                              Re-run all
                            </Button>
                          ) : null}
                          {confirmRerun ? (
                            <>
                              <Button variant="ghost" onClick={() => setConfirmRerun(false)}>
                                Cancel
                              </Button>
                              <Button variant="danger" onClick={() => void run("all")}>
                                Overwrite {doneCount} gradings
                              </Button>
                            </>
                          ) : null}
                        </>
                      )}
                    </>
                  )}
                </div>
              </div>

              {running ? (
                <div className="border-t border-line px-3.5 py-3" aria-live="polite" aria-atomic="true">
                  <div className="flex items-center gap-3">
                    <ProgressBar
                      value={progress.done}
                      max={progress.total}
                      label="Gradings finished"
                    />
                    <span className="shrink-0 text-[12px] tabular-nums text-ink-soft">
                      {progress.done}/{progress.total}
                    </span>
                    <span className="shrink-0 text-[12px] tabular-nums text-ink-mute">
                      {elapsed}s
                    </span>
                  </div>
                  <p className="mt-1.5 text-[12px] text-ink-mute">
                    <span className="text-match">{progress.ok} graded</span>
                    {progress.error ? (
                      <span className="text-off"> · {progress.error} failed</span>
                    ) : null}
                    {" · "}finished cells are kept if you stop
                  </p>
                </div>
              ) : null}

              {blocked ? (
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-line px-3.5 py-2.5 text-[12px] text-ink-soft">
                  <KeyIcon size={13} className="text-near" />
                  <span>
                    Missing a key for{" "}
                    <span className="font-medium">
                      {missingKeys.map((id: ProviderId) => providerMeta(id).short).join(", ")}
                    </span>
                    .
                  </span>
                  <button
                    type="button"
                    onClick={() => setProvidersOpen(true)}
                    className="font-medium text-harbor underline-offset-2 hover:underline"
                  >
                    Add it in Providers
                  </button>
                </div>
              ) : null}

              {!running && lastRun ? (
                <p className="border-t border-line px-3.5 py-2.5 text-[12px] text-ink-mute">
                  Last run: <span className="text-match">{lastRun.ok} graded</span>
                  {lastRun.error ? <span className="text-off"> · {lastRun.error} failed</span> : null}{" "}
                  · {lastRun.seconds.toFixed(1)}s
                  {errorCount ? (
                    <>
                      {" · "}
                      <span className="text-off">
                        {errorCount} failed cell{errorCount === 1 ? "" : "s"} — open one to retry
                      </span>
                    </>
                  ) : null}
                </p>
              ) : null}
            </section>

            <ResultsSection
              rows={dataset.rows}
              models={models}
              results={results}
              exporting={exporting}
              onExport={() => void exportXlsx()}
              onRetry={retryCell}
              onPickModels={() => setPickerOpen(true)}
            />

            <p className="pt-1 text-center text-[11.5px] leading-5 text-ink-mute">
              {storageNote
                ? "This run is too large to autosave — export it to keep the results."
                : "Dataset, models and results are autosaved in this browser. Export an XLSX to share them."}
            </p>
          </div>
        )}
      </main>

      <ProvidersModal
        open={providersOpen}
        providers={providers}
        onClose={() => setProvidersOpen(false)}
        onSave={saveProviders}
      />

      <ModelPicker
        open={pickerOpen}
        providers={providers}
        selected={models}
        onClose={() => setPickerOpen(false)}
        onChange={setModels}
        onOpenProviders={() => {
          setPickerOpen(false);
          setProvidersOpen(true);
        }}
      />

      <div
        role="status"
        aria-live="polite"
        className="pointer-events-none fixed bottom-5 left-1/2 z-50 -translate-x-1/2"
      >
        {toast ? (
          <div className="animate-toast whitespace-nowrap rounded-full bg-ink px-4 py-2 text-[12.5px] font-medium text-white shadow-[0_12px_30px_-12px_rgb(23_33_40/0.5)]">
            {toast}
          </div>
        ) : null}
      </div>
    </div>
  );
}
