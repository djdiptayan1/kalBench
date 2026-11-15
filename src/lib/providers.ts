import type { CaseRow, ModelInfo, ProviderId } from "./types";

export type ProviderMeta = {
  id: ProviderId;
  label: string;
  short: string;
  baseURL: string;
  keyHint: string;
  note: string;
};

export const PROVIDERS: ProviderMeta[] = [
  {
    id: "openai",
    label: "OpenAI",
    short: "OpenAI",
    baseURL: "https://api.openai.com/v1",
    keyHint: "sk-…",
    note: "Platform API key. Any chat model your account can access.",
  },
  {
    id: "gemini",
    label: "Google Gemini",
    short: "Gemini",
    baseURL: "https://generativelanguage.googleapis.com/v1beta",
    keyHint: "AIza…",
    note: "Google AI Studio key. Models come from the Generative Language API.",
  },
  {
    id: "openrouter",
    label: "OpenRouter",
    short: "OpenRouter",
    baseURL: "https://openrouter.ai/api/v1",
    keyHint: "sk-or-…",
    note: "One key, many vendors. Public pricing is shown per 1M tokens.",
  },
  {
    id: "keyproxy",
    label: "KeyProxy",
    short: "KeyProxy",
    baseURL: "https://keyproxy-hjxpr2mqoa-el.a.run.app/v1",
    keyHint: "sk-kp-…",
    note: "OpenAI-compatible gateway. Pricing comes from its /v1/models payload.",
  },
  {
    id: "litellm",
    label: "LiteLLM",
    short: "LiteLLM",
    baseURL: "",
    keyHint: "sk-…",
    note: "Internal gateway. Enter your gateway base URL (ending in /v1) and virtual key. Reports gateway overhead and cost when available.",
  },
];

export function providerMeta(id: ProviderId): ProviderMeta {
  return PROVIDERS.find((p) => p.id === id) ?? PROVIDERS[0];
}

export function modelKey(model: Pick<ModelInfo, "provider" | "id">): string {
  return `${model.provider}:${model.id}`;
}

export function resultKey(row: number, model: Pick<ModelInfo, "provider" | "id">): string {
  return `${row}|${modelKey(model)}`;
}

export function formatCost(usd: number | null | undefined): string {
  if (usd === null || usd === undefined || !Number.isFinite(usd)) return "—";
  if (usd === 0) return "$0";
  if (usd < 0.0001) return "<$0.0001";
  if (usd < 0.01) return `$${usd.toFixed(4)}`;
  if (usd < 1) return `$${usd.toFixed(3)}`;
  return `$${usd.toFixed(2)}`;
}

export function formatPrice(perMillion: number | null | undefined): string {
  if (perMillion === null || perMillion === undefined) return "—";
  if (perMillion === 0) return "free";
  return `$${perMillion < 0.1 ? perMillion.toFixed(3) : perMillion.toFixed(2)}/M`;
}

export function formatTokens(n: number | null | undefined): string {
  if (n === null || n === undefined) return "—";
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return String(n);
}

export function formatMs(ms: number | null | undefined): string {
  if (ms === null || ms === undefined) return "—";
  if (ms >= 1000) return `${(ms / 1000).toFixed(1)}s`;
  return `${Math.round(ms)}ms`;
}

export function formatMarks(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "—";
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}

export function formatPct(x: number | null | undefined): string {
  if (x === null || x === undefined || !Number.isFinite(x)) return "—";
  return `${Math.round(x * 100)}%`;
}

/** A share as a percentage with one decimal below 10%, e.g. "2.4%" or "38%". */
export function formatShare(x: number | null | undefined): string {
  if (x === null || x === undefined || !Number.isFinite(x)) return "—";
  const pct = Math.abs(x) * 100;
  if (pct === 0) return "0%";
  return `${pct < 10 ? pct.toFixed(1) : Math.round(pct)}%`;
}

/** Cost in USD from token counts and per-1M-token prices. */
export function costOf(
  inputTokens: number | null,
  outputTokens: number | null,
  inputPrice: number | null,
  outputPrice: number | null,
): number | null {
  if (inputPrice === null || outputPrice === null) return null;
  const inCost = ((inputTokens ?? 0) / 1_000_000) * inputPrice;
  const outCost = ((outputTokens ?? 0) / 1_000_000) * outputPrice;
  return inCost + outCost;
}

/**
 * Rough token estimate for one grading call. Deliberately conservative: the
 * number is shown as "≈" before a run, not billed.
 */
export function estimateTokens(row: CaseRow): { input: number; output: number } {
  const promptChars =
    row.question.length +
    row.rubric.length +
    row.referenceAnswer.length +
    row.candidateAnswer.length +
    row.checks.join(" ").length +
    row.criteria.reduce((sum, c) => sum + c.label.length + 8, 0);
  const input = Math.ceil(promptChars / 4) + 220;
  const output = 140 + row.criteria.length * 42 + row.checks.length * 24;
  return { input, output };
}

export type RunEstimate = {
  tasks: number;
  costUsd: number | null;
  unpriced: number;
  seconds: number;
  tokens: number;
};

/** Pre-flight estimate so nobody starts a paid run blind. */
export function estimateRun(
  rows: CaseRow[],
  models: ModelInfo[],
  concurrency: number,
  includeRow?: (row: CaseRow) => boolean,
): RunEstimate {
  const selected = includeRow ? rows.filter(includeRow) : rows;
  let costUsd = 0;
  let priced = 0;
  let unpriced = 0;
  let tokens = 0;
  for (const row of selected) {
    const estimate = estimateTokens(row);
    tokens += estimate.input + estimate.output;
    for (const model of models) {
      const cost = costOf(estimate.input, estimate.output, model.inputPrice, model.outputPrice);
      if (cost === null) {
        unpriced += 1;
      } else {
        costUsd += cost;
        priced += 1;
      }
    }
  }
  const tasks = selected.length * models.length;
  // ~3.5s per call at the default concurrency, with headroom for long rubrics.
  const seconds = Math.ceil(tasks / Math.max(1, concurrency)) * 3.5;
  return {
    tasks,
    costUsd: priced ? costUsd : null,
    unpriced,
    seconds,
    tokens,
  };
}
