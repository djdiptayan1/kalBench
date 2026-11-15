import { resultKey } from "./providers";
import type { CaseRow, GradeCell, ModelInfo } from "./types";

export type ModelSummary = {
  model: ModelInfo;
  graded: number;
  errors: number;
  compared: number;
  /** Mean absolute error against author marks, in raw marks. */
  mae: number | null;
  /** Mean absolute error as a share of each question's maximum. Fair across mixed mark scales. */
  maePct: number | null;
  /** Share of gradings that exactly match the author. */
  exact: number | null;
  /** Share of gradings within 1 raw mark of the author. */
  within1: number | null;
  /** Share of gradings within 10% of the question's marks. */
  within10: number | null;
  /** Mean signed error: positive means the model is more lenient than the author. */
  bias: number | null;
  /** Mean signed error as a share of the question's marks. */
  biasPct: number | null;
  avgLatencyMs: number | null;
  p95LatencyMs: number | null;
  inputTokens: number | null;
  outputTokens: number | null;
  outputTokensPerSecond: number | null;
  avgGatewayOverheadMs: number | null;
  errorRate: number | null;
  costUsd: number | null;
  costPer1k: number | null;
};

function percentile(values: number[], p: number): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[idx];
}

export function summarize(
  rows: CaseRow[],
  models: ModelInfo[],
  results: Record<string, GradeCell>,
): ModelSummary[] {
  return models.map((model) => {
    const cells: GradeCell[] = [];
    const deltas: { delta: number; share: number }[] = [];
    const latencies: number[] = [];
    let inputTokens = 0;
    let outputTokens = 0;
    let costUsd = 0;
    let hasCost = false;
    let missingCost = false;
    let missingInput = false;
    let missingOutput = false;
    let speedTokens = 0;
    let speedMs = 0;
    const overheads: number[] = [];

    for (const row of rows) {
      const cell = results[resultKey(row.row, model)];
      if (!cell) continue;
      cells.push(cell);
      if (cell.latencyMs) latencies.push(cell.latencyMs);
      inputTokens += cell.inputTokens ?? 0;
      outputTokens += cell.outputTokens ?? 0;
      if (cell.status === "ok") {
        missingInput ||= cell.inputTokens == null;
        missingOutput ||= cell.outputTokens == null;
        missingCost ||= cell.costUsd == null;
        if (cell.outputTokens != null && cell.latencyMs > 0) {
          speedTokens += cell.outputTokens;
          speedMs += cell.latencyMs;
        }
      }
      if (cell.gatewayOverheadMs != null) overheads.push(cell.gatewayOverheadMs);
      if (cell.costUsd !== null && cell.costUsd !== undefined) {
        costUsd += cell.costUsd;
        hasCost = true;
      }
      if (
        cell.status === "ok" &&
        cell.marks !== null &&
        row.authorMarks !== null &&
        Number.isFinite(row.authorMarks)
      ) {
        const delta = cell.marks - row.authorMarks;
        deltas.push({
          delta,
          share: row.maxMarks > 0 ? delta / row.maxMarks : 0,
        });
      }
    }

    const graded = cells.filter((c) => c.status === "ok").length;
    const compared = deltas.length;
    const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;
    const mae = compared ? mean(deltas.map((d) => Math.abs(d.delta))) : null;
    const maePct = compared ? mean(deltas.map((d) => Math.abs(d.share))) : null;
    const exact = compared ? deltas.filter((d) => Math.abs(d.delta) < 1e-9).length / compared : null;
    const within1 = compared
      ? deltas.filter((d) => Math.abs(d.delta) <= 1 + 1e-9).length / compared
      : null;
    const within10 = compared
      ? deltas.filter((d) => Math.abs(d.share) <= 0.1 + 1e-9).length / compared
      : null;
    const bias = compared ? mean(deltas.map((d) => d.delta)) : null;
    const biasPct = compared ? mean(deltas.map((d) => d.share)) : null;
    const avgLatencyMs = latencies.length ? mean(latencies) : null;
    const totalCost = hasCost && !missingCost ? costUsd : null;

    return {
      model,
      graded,
      errors: cells.length - graded,
      compared,
      mae,
      maePct,
      exact,
      within1,
      within10,
      bias,
      biasPct,
      avgLatencyMs,
      p95LatencyMs: percentile(latencies, 95),
      inputTokens: cells.length && !missingInput ? inputTokens : null,
      outputTokens: cells.length && !missingOutput ? outputTokens : null,
      outputTokensPerSecond: speedMs ? speedTokens / (speedMs / 1000) : null,
      avgGatewayOverheadMs: overheads.length ? mean(overheads) : null,
      errorRate: cells.length ? (cells.length - graded) / cells.length : null,
      costUsd: totalCost,
      costPer1k: totalCost !== null && graded ? (totalCost / graded) * 1000 : null,
    };
  });
}
