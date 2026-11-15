"use client";

import { useId, useMemo, useState } from "react";
import { EvidenceDrawer } from "@/components/evidence";
import { Performance } from "@/components/performance";
import {
  ChevronDownIcon,
  DownloadIcon,
  SearchIcon,
  XIcon,
} from "@/components/icons";
import { KindChip } from "@/components/kind";
import { Button, MarkRuler, cn } from "@/components/ui";
import { TONE_PILL, TONE_RAIL, TONE_TEXT, deltaSentence, formatDelta, toneFor } from "@/lib/delta";
import { groupByQuestion } from "@/lib/kinds";
import {
  formatCost,
  formatMarks,
  formatMs,
  formatPct,
  formatShare,
  modelKey,
  providerMeta,
  resultKey,
} from "@/lib/providers";
import { summarize } from "@/lib/stats";
import type { CaseRow, GradeCell, ModelInfo, QuestionGroup } from "@/lib/types";

type Filter = "all" | "gap" | "errors" | "unmarked";
type Sort = "dataset" | "gap";

function rowGap(row: CaseRow, models: ModelInfo[], results: Record<string, GradeCell>): number {
  if (row.authorMarks === null || row.maxMarks <= 0) return -1;
  let gap = 0;
  for (const model of models) {
    const cell = results[resultKey(row.row, model)];
    if (!cell || cell.status !== "ok" || cell.marks === null) continue;
    gap = Math.max(gap, Math.abs(cell.marks - row.authorMarks) / row.maxMarks);
  }
  return gap;
}

function rowHasError(row: CaseRow, models: ModelInfo[], results: Record<string, GradeCell>): boolean {
  return models.some((model) => results[resultKey(row.row, model)]?.status === "error");
}

function answerPreview(row: CaseRow): string {
  const text = row.candidateAnswer.replace(/\s+/g, " ").trim();
  return text.length > 140 ? `${text.slice(0, 140)}…` : text;
}

export function ResultsSection({
  rows,
  models,
  results,
  exporting,
  onExport,
  onRetry,
  onPickModels,
}: {
  rows: CaseRow[];
  models: ModelInfo[];
  results: Record<string, GradeCell>;
  exporting: boolean;
  onExport: () => void;
  onRetry: (row: CaseRow, model: ModelInfo) => Promise<void>;
  onPickModels: () => void;
}) {
  const [open, setOpen] = useState<{ row: number; model: string | null } | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [sort, setSort] = useState<Sort>("dataset");
  const [query, setQuery] = useState("");
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set());
  const sortId = useId();
  const searchId = useId();

  const summaries = useMemo(() => summarize(rows, models, results), [rows, models, results]);
  const totalCells = rows.length * models.length;
  const done = Object.keys(results).length;
  const okCount = Object.values(results).filter((cell) => cell.status === "ok").length;
  const errorCount = Object.values(results).filter((cell) => cell.status === "error").length;

  const counts = useMemo(() => {
    let gap = 0;
    let errors = 0;
    let unmarked = 0;
    for (const row of rows) {
      if (rowGap(row, models, results) > 0.1) gap += 1;
      if (rowHasError(row, models, results)) errors += 1;
      if (row.authorMarks === null) unmarked += 1;
    }
    return { all: rows.length, gap, errors, unmarked };
  }, [rows, models, results]);

  const groups = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const mapped = groupByQuestion(rows).map((group) => {
      const visible = group.rows.filter((row) => {
        if (
          needle &&
          !`${row.caseId} ${row.questionId} ${row.candidateId} ${row.question}`
            .toLowerCase()
            .includes(needle)
        ) {
          return false;
        }
        if (filter === "gap") return rowGap(row, models, results) > 0.1;
        if (filter === "errors") return rowHasError(row, models, results);
        if (filter === "unmarked") return row.authorMarks === null;
        return true;
      });
      if (sort === "gap") {
        visible.sort((a, b) => rowGap(b, models, results) - rowGap(a, models, results));
      }
      return { group, visible };
    });

    const kept = mapped.filter((item) => item.visible.length > 0);
    if (sort === "gap") {
      kept.sort((a, b) => {
        const gapA = Math.max(...a.visible.map((row) => rowGap(row, models, results)));
        const gapB = Math.max(...b.visible.map((row) => rowGap(row, models, results)));
        return gapB - gapA;
      });
    }
    return kept.map((item) => ({ ...item.group, rows: item.visible }) as QuestionGroup);
  }, [rows, models, results, filter, sort, query]);

  const filteredCount = groups.reduce((sum, group) => sum + group.rows.length, 0);

  const openRow = open ? (rows.find((row) => row.row === open.row) ?? null) : null;

  if (!done) {
    return (
      <section
        aria-label="Results"
        className="rounded-card border border-dashed border-line-strong px-5 py-8 text-center"
      >
        <p className="text-[13px] font-medium">No gradings yet</p>
        <p className="mx-auto mt-1 max-w-[52ch] text-[12.5px] leading-[1.6] text-ink-soft">
          Pick models in the row above, then run the benchmark. Cells stream in as each grading
          finishes, and the scoreboard fills up with it.
        </p>
        {!models.length ? (
          <Button size="sm" className="mt-3" onClick={onPickModels}>
            Pick models
          </Button>
        ) : null}
      </section>
    );
  }

  const chips: { id: Filter; label: string; count: number }[] = [
    { id: "all", label: "All", count: counts.all },
    { id: "gap", label: "Off by >10%", count: counts.gap },
    { id: "errors", label: "Failed calls", count: counts.errors },
    { id: "unmarked", label: "No author mark", count: counts.unmarked },
  ];

  return (
    <section aria-label="Results" className="space-y-3.5">
      {/* Scoreboard ------------------------------------------------------- */}
      <div className="overflow-hidden rounded-card border border-line bg-bg">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-line px-3.5 py-2.5">
          <h2 className="text-[13px] font-semibold tracking-[-0.005em]">Model scoreboard</h2>
          <span className="text-[12px] text-ink-mute">
            {okCount}/{totalCells} graded
            {errorCount ? <span className="text-off"> · {errorCount} failed</span> : null}
          </span>
          <Button
            size="sm"
            variant="secondary"
            className="ml-auto"
            onClick={onExport}
            busy={exporting}
          >
            <DownloadIcon size={14} />
            Export XLSX
          </Button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] border-collapse text-left">
            <thead>
              <tr className="border-b border-line text-[11.5px] font-medium text-ink-mute">
                <th scope="col" className="px-3.5 py-1.5">
                  Model
                </th>
                <th scope="col" className="px-3 py-1.5" title="Mean absolute error as a share of each question's maximum marks">
                  Avg error
                </th>
                <th scope="col" className="px-3 py-1.5" title="Share of gradings that exactly match the author">
                  Exact
                </th>
                <th scope="col" className="px-3 py-1.5" title="Share of gradings within 10% of the question's maximum">
                  Within 10%
                </th>
                <th scope="col" className="px-3 py-1.5" title="Signed error. Positive means the model gives more marks than the author.">
                  Bias
                </th>
                <th scope="col" className="px-3 py-1.5" title="95th percentile latency">
                  Latency p95
                </th>
                <th scope="col" className="px-3 py-1.5 text-right">
                  Cost
                </th>
              </tr>
            </thead>
            <tbody>
              {summaries.map((item) => {
                const bias = item.bias;
                const biasTone = bias === null ? "text-ink-mute" : bias > 0.05 ? "text-near" : bias < -0.05 ? "text-harbor" : "text-ink-soft";
                return (
                  <tr
                    key={modelKey(item.model)}
                    className="border-b border-line last:border-0 hover:bg-panel/60"
                  >
                    <th scope="row" className="max-w-[300px] px-3.5 py-2 text-left align-middle">
                      <div className="truncate text-[12.5px] font-medium" title={item.model.label}>
                        {item.model.label}
                      </div>
                      <div className="text-[11px] text-ink-mute">
                        {providerMeta(item.model.provider).short} · {item.graded}/{rows.length} graded
                        {item.errors ? <span className="text-off"> · {item.errors} failed</span> : null}
                      </div>
                    </th>
                    <td className="px-3 py-2">
                      <div className="flex items-center gap-2">
                        <span className="tnum w-11 text-[13px] font-medium">
                          {formatShare(item.maePct)}
                        </span>
                        <span
                          className="h-1.5 w-14 overflow-hidden rounded-full bg-line"
                          title={`MAE ${formatMarks(item.mae)} marks`}
                        >
                          <span
                            className="block h-full rounded-full bg-harbor"
                            style={{ width: `${Math.min(100, (item.maePct ?? 0) * 1000)}%` }}
                          />
                        </span>
                      </div>
                    </td>
                    <td className="px-3 py-2 tnum text-[12.5px]">{formatPct(item.exact)}</td>
                    <td className="px-3 py-2 tnum text-[12.5px]">{formatPct(item.within10)}</td>
                    <td className="px-3 py-2">
                      <div className={cn("flex items-baseline gap-1.5", biasTone)}>
                        <span className="tnum text-[12.5px] font-medium">
                          {formatDelta(bias)}
                        </span>
                        <span className="text-[11px]">
                          {bias === null
                            ? ""
                            : bias > 0.05
                              ? "lenient"
                              : bias < -0.05
                                ? "strict"
                                : "even"}
                        </span>
                      </div>
                      <div className="text-[11px] text-ink-mute">
                        {formatShare(item.biasPct)} of marks
                      </div>
                    </td>
                    <td className="px-3 py-2">
                      <div className="tnum text-[12.5px]">{formatMs(item.p95LatencyMs)}</div>
                      <div className="tnum text-[11px] text-ink-mute">
                        avg {formatMs(item.avgLatencyMs)}
                      </div>
                    </td>
                    <td className="px-3 py-2 text-right">
                      <div className="tnum text-[12.5px]">{formatCost(item.costUsd)}</div>
                      <div className="tnum text-[11px] text-ink-mute">
                        {item.costPer1k === null ? "no price" : `${formatCost(item.costPer1k)}/1k`}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Matrix ----------------------------------------------------------- */}
      <div className="overflow-hidden rounded-card border border-line bg-bg">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-line px-3.5 py-2.5">
          <h2 className="text-[13px] font-semibold tracking-[-0.005em]">Case by case</h2>
          <span className="text-[12px] text-ink-mute">
            {filteredCount} of {rows.length} cases · grouped by question
          </span>

          <div className="ml-auto flex flex-wrap items-center gap-1.5">
            <div className="relative">
              <SearchIcon
                size={14}
                className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-ink-mute"
              />
              <label htmlFor={searchId} className="sr-only">
                Find a case or candidate
              </label>
              <input
                id={searchId}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Find a case or candidate"
                className="h-8 w-[210px] rounded-[7px] border border-line bg-bg pl-7 pr-7 text-[12px] text-ink placeholder:text-ink-mute"
              />
              {query ? (
                <button
                  type="button"
                  onClick={() => setQuery("")}
                  aria-label="Clear search"
                  className="absolute right-1 top-1/2 grid h-6 w-6 -translate-y-1/2 place-items-center rounded-[5px] text-ink-mute hover:bg-panel hover:text-ink"
                >
                  <XIcon size={12} />
                </button>
              ) : null}
            </div>
            <label htmlFor={sortId} className="sr-only">
              Sort cases
            </label>
            <select
              id={sortId}
              value={sort}
              onChange={(event) => setSort(event.target.value as Sort)}
              className="h-8 rounded-[7px] border border-line bg-bg px-2 text-[12px] text-ink-soft"
            >
              <option value="dataset">Dataset order</option>
              <option value="gap">Largest gap first</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 border-b border-line px-3.5 py-2">
          {chips.map((chip) => (
            <button
              key={chip.id}
              type="button"
              aria-pressed={filter === chip.id}
              onClick={() => setFilter(chip.id)}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-[6px] border px-2 py-1 text-[11.5px] font-medium transition-colors",
                filter === chip.id
                  ? "border-ink bg-ink text-white"
                  : "border-line bg-bg text-ink-soft hover:border-line-strong hover:bg-panel",
              )}
            >
              {chip.label}
              <span
                className={cn(
                  "tnum rounded-[4px] px-1 text-[10.5px]",
                  filter === chip.id ? "bg-white/15 text-white" : "bg-panel text-ink-mute",
                )}
              >
                {chip.count}
              </span>
            </button>
          ))}
          <span className="ml-auto hidden items-center gap-x-3 text-[11px] text-ink-mute lg:flex">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-match" aria-hidden />
              exact
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-near" aria-hidden />
              within 10%
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-off" aria-hidden />
              off by &gt;10%
            </span>
            <span>tone = gap ÷ marks</span>
          </span>
        </div>

        {filteredCount === 0 ? (
          <div className="px-4 py-10 text-center">
            <p className="text-[13px] font-medium">Nothing matches that view</p>
            <p className="mt-1 text-[12.5px] text-ink-soft">
              Try a different filter, or clear the search.
            </p>
            <Button
              size="sm"
              variant="ghost"
              className="mt-2"
              onClick={() => {
                setFilter("all");
                setQuery("");
              }}
            >
              Reset filters
            </Button>
          </div>
        ) : (
          <div className="max-h-[min(72vh,860px)] overflow-auto overscroll-contain">
            <table
              className="w-full border-separate border-spacing-0 text-left"
              style={{ minWidth: 250 + models.length * 208 }}
            >
              <thead>
                <tr>
                  <th
                    scope="col"
                    className="sticky left-0 top-0 z-30 w-[250px] min-w-[250px] border-b border-r border-line bg-panel px-3 py-2 text-left align-bottom"
                  >
                    <span className="text-[11.5px] font-medium text-ink-mute">Case · author</span>
                  </th>
                  {models.map((model) => (
                    <th
                      key={modelKey(model)}
                      scope="col"
                      className="sticky top-0 z-20 min-w-[208px] border-b border-line bg-panel px-3 py-2 text-left align-bottom"
                    >
                      <div className="truncate text-[12px] font-medium text-ink" title={model.label}>
                        {model.label}
                      </div>
                      <div className="text-[11px] font-normal text-ink-mute">
                        {providerMeta(model.provider).short}
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              {groups.map((group) => {
                const isCollapsed = collapsed.has(group.questionId);
                return (
                  <tbody key={group.questionId}>
                    <tr>
                      <th
                        colSpan={models.length + 1}
                        scope="colgroup"
                        className="border-b border-line bg-panel-deep p-0 text-left"
                      >
                        <div className="sticky left-0 flex flex-wrap items-center gap-x-2 gap-y-1 px-3 py-2">
                          <button
                            type="button"
                            onClick={() =>
                              setCollapsed((prev) => {
                                const next = new Set(prev);
                                if (next.has(group.questionId)) next.delete(group.questionId);
                                else next.add(group.questionId);
                                return next;
                              })
                            }
                            aria-expanded={!isCollapsed}
                            aria-label={`${isCollapsed ? "Expand" : "Collapse"} question ${group.questionId}`}
                            className="grid h-6 w-6 shrink-0 place-items-center rounded-[5px] text-ink-mute transition-colors hover:bg-bg hover:text-ink"
                          >
                            <ChevronDownIcon
                              size={14}
                              className={cn("transition-transform duration-150", isCollapsed && "-rotate-90")}
                            />
                          </button>
                          <KindChip kind={group.kind} />
                          <span className="font-mono text-[11px] text-ink-soft">{group.questionId}</span>
                          <span
                            className="max-w-[52ch] truncate text-[12px] font-medium text-ink"
                            title={group.question}
                          >
                            {group.question}
                          </span>
                          <span className="ml-auto flex flex-wrap items-center gap-x-2 text-[11px] font-normal text-ink-mute">
                            <span className="tnum">{formatMarks(group.maxMarks)} marks</span>
                            {group.criteria.length ? (
                              <span>· {group.criteria.length} criteria</span>
                            ) : null}
                            {group.checks.length ? <span>· {group.checks.length} checks</span> : null}
                            <span>
                              · {group.rows.length} answer{group.rows.length === 1 ? "" : "s"}
                            </span>
                          </span>
                        </div>
                      </th>
                    </tr>

                    {isCollapsed
                      ? null
                      : group.rows.map((row) => (
                          <tr key={row.row} className="group/row">
                            <th
                              scope="row"
                              className="sticky left-0 z-10 border-b border-r border-line bg-bg px-3 py-2.5 text-left align-top group-hover/row:bg-panel"
                            >
                              <div className="flex items-center gap-2">
                                <span className="font-mono text-[11.5px] text-ink">{row.caseId}</span>
                                <span className="max-w-[90px] truncate rounded-[4px] bg-panel px-1 py-0.5 text-[11px] text-ink-soft">
                                  {row.candidateId}
                                </span>
                                <span
                                  className="ml-auto shrink-0 text-[12px]"
                                  title="The author's mark, used as the baseline"
                                >
                                  <span className="text-[10.5px] text-ink-mute">author </span>
                                  <span className="tnum font-medium">{formatMarks(row.authorMarks)}</span>
                                  <span className="tnum text-ink-mute">/{formatMarks(row.maxMarks)}</span>
                                </span>
                              </div>
                              <p
                                className="mt-1 line-clamp-1 text-[11.5px] leading-[1.5] text-ink-mute"
                                title={row.candidateAnswer}
                              >
                                {answerPreview(row) || "No answer text"}
                              </p>
                            </th>
                            {models.map((model) => {
                              const key = resultKey(row.row, model);
                              const cell = results[key];
                              return (
                                <td key={modelKey(model)} className="border-b border-line p-0 align-top">
                                  <ResultCell
                                    row={row}
                                    model={model}
                                    cell={cell}
                                    onOpen={() => setOpen({ row: row.row, model: modelKey(model) })}
                                  />
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                  </tbody>
                );
              })}
            </table>
          </div>
        )}
      </div>
      <Performance summaries={summaries} />

      {openRow ? (
        <EvidenceDrawer
          row={openRow}
          models={models}
          results={results}
          focusModel={open?.model ?? null}
          onClose={() => setOpen(null)}
          onRetry={onRetry}
        />
      ) : null}
    </section>
  );
}

function ResultCell({
  row,
  model,
  cell,
  onOpen,
}: {
  row: CaseRow;
  model: ModelInfo;
  cell: GradeCell | undefined;
  onOpen: () => void;
}) {
  if (!cell) {
    return (
      <div
        className="flex h-full min-h-[84px] items-center px-3 py-3 text-[12px] text-ink-mute"
        title="Not graded yet — use Run remaining"
      >
        Not run
      </div>
    );
  }

  const base =
    "relative block h-full w-full px-3 py-2.5 text-left transition-colors duration-100 focus-visible:z-10";

  if (cell.status === "error" || cell.marks === null) {
    return (
      <button
        type="button"
        onClick={onOpen}
        aria-label={`${row.caseId}, ${model.label}: call failed. Open evidence to see the error and retry.`}
        className={cn(base, "cell-focus bg-bg hover:bg-panel group-hover/row:bg-panel/70")}
      >
        <span className={cn("absolute inset-y-0 left-0 w-[3px]", TONE_RAIL.off)} aria-hidden />
        <span className="flex items-baseline gap-1.5">
          <span className="text-[13px] font-medium text-off">Failed</span>
          <span className="ml-auto text-[11px] text-ink-mute">{formatMs(cell.latencyMs)}</span>
        </span>
        <span className="mt-1 line-clamp-2 text-[11.5px] leading-[1.45] text-ink-soft">
          {cell.error ?? "The grading call failed."}
        </span>
        <span className="mt-1.5 block text-[11px] font-medium text-harbor">Open to retry</span>
      </button>
    );
  }

  const delta = row.authorMarks === null ? null : cell.marks - row.authorMarks;
  const tone = toneFor(delta, row.maxMarks);
  const passed = cell.checks.filter((check) => check.pass).length;

  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={`${row.caseId}, ${model.label}: ${formatMarks(cell.marks)} of ${formatMarks(
        row.maxMarks,
      )}. ${deltaSentence(delta, row.maxMarks)} Open evidence.`}
      title={deltaSentence(delta, row.maxMarks)}
      className={cn(base, "cell-focus bg-bg hover:bg-panel group-hover/row:bg-panel/70")}
    >
      <span className={cn("absolute inset-y-0 left-0 w-[3px]", TONE_RAIL[tone])} aria-hidden />
      <span className="flex items-baseline gap-1.5">
        <span className={cn("tnum text-[17px] leading-none font-semibold", TONE_TEXT[tone])}>
          {formatMarks(cell.marks)}
        </span>
        <span className="tnum text-[12px] text-ink-mute">/{formatMarks(row.maxMarks)}</span>
        {delta !== null ? (
          <span
            className={cn(
              "ml-auto rounded-[5px] px-1.5 py-0.5 text-[10.5px] font-medium tabular-nums",
              TONE_PILL[tone],
            )}
          >
            {formatDelta(delta)}
          </span>
        ) : (
          <span className="ml-auto rounded-[5px] bg-panel px-1.5 py-0.5 text-[10.5px] text-ink-mute">
            no baseline
          </span>
        )}
      </span>

      <span className="mt-1.5 block">
        <MarkRuler
          value={cell.marks}
          max={row.maxMarks}
          author={row.authorMarks}
          tone={tone === "none" ? "harbor" : tone}
        />
      </span>

      <span className="mt-1.5 flex flex-wrap items-center gap-x-1.5 text-[11px] text-ink-mute">
        <span className="tnum">{formatMs(cell.latencyMs)}</span>
        <span aria-hidden>·</span>
        <span className="tnum">{formatCost(cell.costUsd)}</span>
        {cell.checks.length ? (
          <>
            <span aria-hidden>·</span>
            <span className={cn("tnum", passed === cell.checks.length ? "text-match" : "text-ink-soft")}>
              {passed}/{cell.checks.length} checks
            </span>
          </>
        ) : null}
      </span>

      <span className="mt-1 line-clamp-2 block text-[11.5px] leading-[1.45] text-ink-soft">
        {cell.reason || "No reason returned."}
      </span>
    </button>
  );
}
