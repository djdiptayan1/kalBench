import { formatMarks } from "./providers";

/**
 * Agreement tone. Bands are shares of the question's maximum, not raw marks,
 * because the bank mixes 5-mark video questions with 100-mark artifacts.
 */
export type MarkTone = "match" | "near" | "off" | "none";

export const EXACT_BAND = 1e-9;
export const NEAR_BAND = 0.1;

export function toneFor(delta: number | null, maxMarks: number): MarkTone {
  if (delta === null || !Number.isFinite(delta) || !Number.isFinite(maxMarks) || maxMarks <= 0) {
    return "none";
  }
  const share = Math.abs(delta) / maxMarks;
  if (share <= EXACT_BAND) return "match";
  if (share <= NEAR_BAND + 1e-9) return "near";
  return "off";
}

/** "±0", "+1.5", "−2". Uses a true minus sign so columns line up. */
export function formatDelta(delta: number | null | undefined): string {
  if (delta === null || delta === undefined || !Number.isFinite(delta)) return "—";
  const rounded = Math.round(delta * 10) / 10;
  if (rounded === 0) return "±0";
  return `${rounded > 0 ? "+" : "−"}${formatMarks(Math.abs(rounded))}`;
}

export function deltaShare(delta: number | null | undefined, maxMarks: number): number | null {
  if (delta === null || delta === undefined || !Number.isFinite(delta)) return null;
  if (!Number.isFinite(maxMarks) || maxMarks <= 0) return null;
  return delta / maxMarks;
}

/** Human sentence for tooltips and screen readers. */
export function deltaSentence(delta: number | null, maxMarks: number): string {
  if (delta === null || !Number.isFinite(delta)) return "No author mark to compare against.";
  const share = deltaShare(delta, maxMarks);
  const pct = share === null ? null : Math.round(Math.abs(share) * 100);
  if (Math.abs(delta) < 1e-9) return "Exactly the author's mark.";
  const direction = delta > 0 ? "more lenient than the author" : "stricter than the author";
  const amount = `${formatMarks(Math.abs(Math.round(delta * 10) / 10))} mark${
    Math.abs(delta) === 1 ? "" : "s"
  }`;
  return `${amount} ${direction}${pct === null ? "" : ` (${pct}% of the maximum)`}.`;
}

export const TONE_PILL: Record<MarkTone, string> = {
  match: "bg-match-soft text-match",
  near: "bg-near-soft text-near",
  off: "bg-off-soft text-off",
  none: "bg-panel text-ink-mute",
};

export const TONE_TEXT: Record<MarkTone, string> = {
  match: "text-match",
  near: "text-near",
  off: "text-off",
  none: "text-ink-mute",
};

export const TONE_RAIL: Record<MarkTone, string> = {
  match: "bg-match",
  near: "bg-near",
  off: "bg-off",
  none: "bg-line-strong",
};

export const TONE_BAR: Record<Exclude<MarkTone, "none">, "match" | "near" | "off"> = {
  match: "match",
  near: "near",
  off: "off",
};
