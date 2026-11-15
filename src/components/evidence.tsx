"use client";

import { useEffect, useId, useRef, useState } from "react";
import {
  CheckIcon,
  RefreshIcon,
  XIcon,
} from "@/components/icons";
import { KindChip } from "@/components/kind";
import { RubricText } from "@/components/markdown";
import {
  Button,
  Chip,
  CopyButton,
  IconButton,
  MarkRuler,
  cn,
  useDialogFocus,
} from "@/components/ui";
import {
  TONE_PILL,
  TONE_TEXT,
  deltaSentence,
  formatDelta,
  toneFor,
} from "@/lib/delta";
import {
  formatCost,
  formatMarks,
  formatMs,
  formatTokens,
  modelKey,
  providerMeta,
  resultKey,
} from "@/lib/providers";
import type { CaseRow, GradeCell, ModelInfo } from "@/lib/types";

type Tab = "question" | "rubric" | "checks" | "reference" | "answer";

/**
 * The evidence panel: the author's baseline is pinned on the left, while each
 * model's verdict — reason, per-criterion marks, checks and cost — scrolls
 * beside it. One scroll container, no nested boxes.
 */
export function EvidenceDrawer({
  row,
  models,
  results,
  focusModel,
  onClose,
  onRetry,
}: {
  row: CaseRow;
  models: ModelInfo[];
  results: Record<string, GradeCell>;
  focusModel: string | null;
  onClose: () => void;
  onRetry: (row: CaseRow, model: ModelInfo) => Promise<void>;
}) {
  const titleId = useId();
  const panelRef = useDialogFocus(true, onClose);
  const [tab, setTab] = useState<Tab>(row.rubric.trim() ? "rubric" : "answer");
  const [pending, setPending] = useState<string | null>(null);
  const focusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!focusModel) return;
    const id = window.setTimeout(() => {
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      focusRef.current?.scrollIntoView({ block: "center", behavior: reduce ? "auto" : "smooth" });
    }, 80);
    return () => window.clearTimeout(id);
  }, [focusModel]);

  const tabs: { id: Tab; label: string; count?: number }[] = [
    { id: "question", label: "Question" },
    { id: "rubric", label: "Rubric" },
    { id: "checks", label: "Checks", count: row.checks.length },
    { id: "reference", label: "Reference" },
    { id: "answer", label: "Answer" },
  ];

  const tabText: string =
    tab === "question"
      ? row.question
      : tab === "rubric"
        ? row.rubric
        : tab === "checks"
          ? row.checks.join("\n")
          : tab === "reference"
            ? row.referenceAnswer
            : row.candidateAnswer;

  async function retry(model: ModelInfo) {
    setPending(modelKey(model));
    try {
      await onRetry(row, model);
    } finally {
      setPending(null);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div
        className="animate-fade absolute inset-0 bg-ink/30 backdrop-blur-[1.5px]"
        onMouseDown={onClose}
        aria-hidden
      />
      <div
        ref={panelRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="animate-drawer relative flex h-full w-full max-w-[1060px] flex-col border-l border-line bg-bg shadow-[-24px_0_60px_-30px_rgb(23_33_40/0.35)] outline-none"
      >
        <header className="flex items-start gap-3 border-b border-line px-4 py-3.5 sm:px-5">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 id={titleId} className="font-mono text-[14px] font-semibold">
                {row.caseId}
              </h2>
              <KindChip kind={row.kind} full />
              <Chip>{row.candidateId}</Chip>
            </div>
            <p className="mt-1 text-[12px] text-ink-mute">
              {row.questionId} · {formatMarks(row.maxMarks)} marks
              {row.criteria.length ? ` · ${row.criteria.length} criteria` : ""}
              {row.checks.length ? ` · ${row.checks.length} checks` : ""}
            </p>
          </div>
          <IconButton label="Close evidence" onClick={onClose} className="ml-auto -mr-1">
            <XIcon size={16} />
          </IconButton>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          <div className="grid lg:grid-cols-[330px_minmax(0,1fr)]">
            {/* Author baseline ------------------------------------------- */}
            <aside className="border-b border-line px-4 py-4 sm:px-5 lg:sticky lg:top-0 lg:self-start lg:border-b-0 lg:border-r">
              <p className="text-[11.5px] text-ink-mute">Author baseline</p>
              <div className="mt-1 flex items-baseline gap-1.5">
                <span className="tnum text-[30px] leading-none font-semibold tracking-[-0.02em]">
                  {formatMarks(row.authorMarks)}
                </span>
                <span className="tnum text-[13px] text-ink-mute">/{formatMarks(row.maxMarks)}</span>
              </div>
              <div className="mt-2">
                <MarkRuler
                  value={row.authorMarks}
                  max={row.maxMarks}
                  size="md"
                  tone="harbor"
                  label={
                    row.authorMarks === null
                      ? "No author mark"
                      : `Author gave ${formatMarks(row.authorMarks)} of ${formatMarks(row.maxMarks)}`
                  }
                />
              </div>

              <p className="mt-3 text-[12.5px] leading-[1.6] text-ink-soft">
                {row.authorReason || (
                  <span className="text-ink-mute">No author reason recorded.</span>
                )}
              </p>

              {row.criteria.length ? (
                <div className="mt-4 border-t border-line pt-3">
                  <p className="text-[11.5px] text-ink-mute">Rubric split</p>
                  <ul className="mt-1.5 space-y-1">
                    {row.criteria.map((criterion) => (
                      <li
                        key={criterion.label}
                        className="flex items-baseline justify-between gap-3 text-[12px]"
                      >
                        <span className="min-w-0 text-ink-soft">{criterion.label}</span>
                        <span className="tnum shrink-0 text-ink-mute">
                          {criterion.marks === null ? "—" : formatMarks(criterion.marks)}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </aside>

            {/* Evidence + verdicts -------------------------------------- */}
            <div className="px-4 py-4 sm:px-5">
              <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Evidence">
                {tabs.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={tab === item.id}
                    onClick={() => setTab(item.id)}
                    className={cn(
                      "rounded-[6px] px-2 py-1 text-[12px] font-medium transition-colors",
                      tab === item.id
                        ? "bg-ink text-white"
                        : "text-ink-soft hover:bg-panel hover:text-ink",
                    )}
                  >
                    {item.label}
                    {item.count ? <span className="ml-1 opacity-70">{item.count}</span> : null}
                  </button>
                ))}
                {tabText.trim() ? (
                  <CopyButton
                    text={tabText}
                    label={`Copy ${tab}`}
                    className="ml-auto"
                  />
                ) : null}
              </div>

              <div className="mt-2 rounded-[10px] border border-line bg-panel/40 px-3.5 py-3">
                {tab === "rubric" ? (
                  row.rubric.trim() ? (
                    <RubricText text={row.rubric} />
                  ) : (
                    <p className="text-[12.5px] text-ink-mute">
                      No rubric for this question — models grade on overall correctness.
                    </p>
                  )
                ) : null}

                {tab === "question" ? (
                  <p className="whitespace-pre-wrap text-[13px] leading-[1.7] text-ink-soft">
                    {row.question}
                  </p>
                ) : null}

                {tab === "checks" ? (
                  row.checks.length ? (
                    <ul className="space-y-1.5">
                      {row.checks.map((check, index) => (
                        <li key={`${check}-${index}`} className="flex gap-2 text-[12.5px] leading-[1.55]">
                          <span className="mt-0.5 font-mono text-[11px] text-ink-mute">
                            {index + 1}
                          </span>
                          <span className="text-ink-soft">{check}</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-[12.5px] text-ink-mute">No checks defined for this case.</p>
                  )
                ) : null}

                {tab === "reference" ? (
                  row.referenceAnswer.trim() ? (
                    <pre className="whitespace-pre-wrap font-sans text-[12.5px] leading-[1.65] text-ink-soft">
                      {row.referenceAnswer}
                    </pre>
                  ) : (
                    <p className="text-[12.5px] text-ink-mute">No reference answer provided.</p>
                  )
                ) : null}

                {tab === "answer" ? (
                  <pre className="whitespace-pre-wrap font-sans text-[12.5px] leading-[1.65] text-ink-soft">
                    {row.candidateAnswer}
                  </pre>
                ) : null}
              </div>

              <div className="mt-5 flex items-baseline justify-between gap-3">
                <h3 className="text-[13px] font-semibold tracking-[-0.005em]">Model verdicts</h3>
                <span className="text-[11.5px] text-ink-mute">
                  {models.length} model{models.length === 1 ? "" : "s"} on this case
                </span>
              </div>

              <div className="mt-2 space-y-2.5">
                {models.map((model) => {
                  const key = modelKey(model);
                  const cell = results[resultKey(row.row, model)];
                  const focused = focusModel === key;
                  const busy = pending === key;
                  return (
                    <article
                      key={key}
                      ref={focused ? focusRef : undefined}
                      aria-label={`${model.label} verdict`}
                      className={cn(
                        "scroll-mt-4 rounded-[12px] border px-3.5 py-3",
                        focused ? "border-harbor/60 bg-harbor-tint" : "border-line bg-bg",
                      )}
                    >
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span className="text-[11.5px] text-ink-mute">
                          {providerMeta(model.provider).short}
                        </span>
                        <span className="text-[13px] font-medium" title={model.label}>
                          {model.label}
                        </span>
                        {focused ? <Chip tone="harbor">opened from here</Chip> : null}

                        {cell?.status === "ok" && cell.marks !== null ? (
                          (() => {
                            const delta = row.authorMarks === null ? null : cell.marks - row.authorMarks;
                            const tone = toneFor(delta, row.maxMarks);
                            return (
                              <span className="ml-auto flex items-baseline gap-1.5">
                                <span className={cn("tnum text-[19px] leading-none font-semibold", TONE_TEXT[tone])}>
                                  {formatMarks(cell.marks)}
                                </span>
                                <span className="tnum text-[12px] text-ink-mute">
                                  /{formatMarks(row.maxMarks)}
                                </span>
                                {delta !== null ? (
                                  <span
                                    className={cn(
                                      "rounded-[5px] px-1.5 py-0.5 text-[10.5px] font-medium tabular-nums",
                                      TONE_PILL[tone],
                                    )}
                                    title={deltaSentence(delta, row.maxMarks)}
                                  >
                                    {formatDelta(delta)}
                                  </span>
                                ) : null}
                              </span>
                            );
                          })()
                        ) : null}
                      </div>

                      {!cell ? (
                        <p className="mt-2 text-[12.5px] text-ink-mute">
                          Not run for this case yet.
                        </p>
                      ) : cell.status === "error" ? (
                        <div className="mt-2">
                          <p className="text-[12.5px] leading-[1.55] text-off">
                            {cell.error ?? "The grading call failed."}
                          </p>
                          <div className="mt-2 flex items-center gap-2">
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() => void retry(model)}
                              busy={busy}
                              disabled={pending !== null}
                            >
                              <RefreshIcon size={13} />
                              Retry
                            </Button>
                            <span className="tnum text-[11px] text-ink-mute">
                              {formatMs(cell.latencyMs)}
                            </span>
                          </div>
                        </div>
                      ) : (
                        <>
                          <p className="mt-2 text-[12.5px] leading-[1.65] text-ink-soft">
                            {cell.reason || "No reason returned."}
                          </p>

                          {row.criteria.length ? (
                            <div className="mt-3">
                              <table className="w-full border-collapse text-left">
                                <thead>
                                  <tr className="text-[11px] text-ink-mute">
                                    <th scope="col" className="py-1 pr-2 font-medium">
                                      Criterion
                                    </th>
                                    <th scope="col" className="w-14 py-1 text-right font-medium">
                                      Max
                                    </th>
                                    <th scope="col" className="w-20 py-1 text-right font-medium">
                                      Awarded
                                    </th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {row.criteria.map((criterion) => {
                                    const score =
                                      cell.criteria.find(
                                        (item) =>
                                          item.label.toLowerCase() === criterion.label.toLowerCase(),
                                      ) ??
                                      cell.criteria.find(
                                        (item) =>
                                          item.label &&
                                          criterion.label
                                            .toLowerCase()
                                            .includes(item.label.toLowerCase()),
                                      );
                                    return (
                                      <tr
                                        key={criterion.label}
                                        className="border-t border-line align-top"
                                      >
                                        <td className="py-1.5 pr-2">
                                          <div className="text-[12px] text-ink-soft">
                                            {criterion.label}
                                          </div>
                                          {score?.note ? (
                                            <div className="mt-0.5 text-[11.5px] leading-[1.5] text-ink-mute">
                                              {score.note}
                                            </div>
                                          ) : null}
                                        </td>
                                        <td className="tnum py-1.5 text-right text-[12px] text-ink-mute">
                                          {criterion.marks === null ? "—" : formatMarks(criterion.marks)}
                                        </td>
                                        <td className="tnum py-1.5 text-right text-[12px] font-medium">
                                          {score ? formatMarks(score.marks) : "—"}
                                        </td>
                                      </tr>
                                    );
                                  })}
                                </tbody>
                              </table>
                              {cell.criteria.length === 0 ? (
                                <p className="mt-1 text-[11.5px] text-ink-mute">
                                  The model returned a total only, without per-criterion marks.
                                </p>
                              ) : null}
                            </div>
                          ) : null}

                          {cell.checks.length ? (
                            <ul className="mt-3 space-y-1.5">
                              {cell.checks.map((check, index) => (
                                <li
                                  key={`${check.check}-${index}`}
                                  className="flex gap-2 text-[12px] leading-[1.5]"
                                >
                                  <span
                                    className={cn(
                                      "mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded-full",
                                      check.pass
                                        ? "bg-match-soft text-match"
                                        : "bg-off-soft text-off",
                                    )}
                                    aria-hidden
                                  >
                                    {check.pass ? <CheckIcon size={10} /> : <XIcon size={10} />}
                                  </span>
                                  <span className="min-w-0 text-ink-soft">
                                    <span className="sr-only">{check.pass ? "Passed: " : "Failed: "}</span>
                                    {check.check}
                                    {check.note ? (
                                      <span className="text-ink-mute"> — {check.note}</span>
                                    ) : null}
                                  </span>
                                </li>
                              ))}
                            </ul>
                          ) : row.checks.length ? (
                            <p className="mt-3 text-[11.5px] text-ink-mute">
                              The model did not report the checks.
                            </p>
                          ) : null}

                          <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-line pt-2 text-[11px] text-ink-mute">
                            <span className="tnum">{formatMs(cell.latencyMs)}</span>
                            <span className="tnum">
                              {formatTokens(cell.inputTokens)} in · {formatTokens(cell.outputTokens)} out
                            </span>
                            <span className="tnum">{formatCost(cell.costUsd)}</span>
                            {cell.gatewayOverheadMs != null ? <span className="tnum">Gateway overhead {cell.gatewayOverheadMs.toFixed(1)} ms</span> : null}
                            {cell.outputTokens != null && cell.latencyMs > 0 ? <span className="tnum">{(cell.outputTokens / (cell.latencyMs / 1000)).toFixed(1)} output tokens/s</span> : null}
                            <Button
                              size="sm"
                              variant="ghost"
                              className="ml-auto"
                              onClick={() => void retry(model)}
                              busy={busy}
                              disabled={pending !== null}
                            >
                              <RefreshIcon size={13} />
                              Retry
                            </Button>
                          </div>

                          {cell.raw ? (
                            <details className="mt-1">
                              <summary className="w-fit cursor-pointer rounded-[5px] px-1 py-0.5 text-[11px] text-ink-mute hover:bg-panel hover:text-ink">
                                Raw response
                              </summary>
                              <pre className="mt-1.5 max-h-52 overflow-auto rounded-[8px] border border-line bg-panel px-3 py-2 font-mono text-[11px] leading-[1.6] text-ink-soft">
                                {cell.raw}
                              </pre>
                            </details>
                          ) : null}
                        </>
                      )}
                    </article>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
