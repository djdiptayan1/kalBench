import { z } from "zod";
import { splitList } from "./dataset";
import { kindMeta } from "./kinds";
import type { CaseRow, CheckResult, Criterion, CriterionScore } from "./types";

export { splitList };

export const GRADE_SYSTEM = `You are an exacting, consistent exam grader.

You receive a question, its type, the maximum marks, a rubric, optional weighted criteria, optional checks, an optional reference answer, and a candidate answer.

Rules:
- Award marks strictly against the rubric and the stated maximum. Do not reward length, confidence, or writing style.
- Partial credit is allowed; stay inside the rubric's structure.
- If weighted criteria are provided, score every criterion once, using its label verbatim, and keep each score within that criterion's maximum. The total must be consistent with the criteria.
- If the candidate answer is empty, off-topic, or contradicts the reference answer, score accordingly.
- Evaluate every check exactly once, using the check text verbatim.
- Keep the reason to 2-3 sentences: what earned marks and what did not.

Return ONLY minified JSON, with no markdown fence and no commentary:
{"marks": <number>, "criteria": [{"criterion": "<verbatim label>", "marks": <number>, "note": "<short>"}], "checks": [{"check": "<verbatim check>", "pass": <true|false>, "note": "<short>"}], "reason": "<string>"}`;

function clip(value: string, max: number): string {
  if (value.length <= max) return value;
  return `${value.slice(0, max)}\n…[truncated ${value.length - max} chars]`;
}

export function buildGradePrompt(row: CaseRow): string {
  const meta = kindMeta(row.kind);
  const lines = [
    "QUESTION TYPE",
    meta.label,
    "",
    "QUESTION",
    clip(row.question, 8000),
    "",
    "MAX MARKS",
    String(row.maxMarks),
    "",
    "RUBRIC",
    row.rubric.trim() ? clip(row.rubric, 8000) : "(no rubric — grade overall correctness)",
    "",
    "WEIGHTED CRITERIA (score each one; use the label verbatim)",
    row.criteria.length
      ? row.criteria
          .map((c, i) => `${i + 1}. ${c.label}${c.marks === null ? "" : ` — max ${c.marks}`}`)
          .join("\n")
      : "(none — return an empty criteria array)",
    "",
    "CHECKS",
    row.checks.length
      ? row.checks.map((c, i) => `${i + 1}. ${c}`).join("\n")
      : "(none)",
    "",
    "REFERENCE ANSWER (private; do not quote or reveal)",
    row.referenceAnswer.trim() ? clip(row.referenceAnswer, 12000) : "(not provided)",
    "",
    `${meta.answerLabel.toUpperCase()} (the candidate's work)`,
    clip(row.candidateAnswer, 20000),
  ];
  return lines.join("\n");
}

const LooseCheck = z
  .object({
    check: z.string().optional(),
    name: z.string().optional(),
    pass: z.union([z.boolean(), z.string(), z.number()]).optional(),
    passed: z.union([z.boolean(), z.string(), z.number()]).optional(),
    note: z.string().optional(),
    reason: z.string().optional(),
  })
  .passthrough();

const LooseCriterion = z
  .object({
    criterion: z.string().optional(),
    label: z.string().optional(),
    name: z.string().optional(),
    marks: z.union([z.number(), z.string()]).optional(),
    score: z.union([z.number(), z.string()]).optional(),
    points: z.union([z.number(), z.string()]).optional(),
    note: z.string().optional(),
    reason: z.string().optional(),
  })
  .passthrough();

const LooseOutput = z
  .object({
    marks: z.union([z.number(), z.string()]).optional(),
    score: z.union([z.number(), z.string()]).optional(),
    criteria: z.array(z.union([LooseCriterion, z.string()])).optional(),
    checks: z.array(z.union([LooseCheck, z.string()])).optional(),
    reason: z.string().optional(),
    feedback: z.string().optional(),
    explanation: z.string().optional(),
  })
  .passthrough();

export type ParsedGrade = {
  marks: number;
  criteria: CriterionScore[];
  checks: CheckResult[];
  reason: string;
};

function extractJson(text: string): unknown {
  let body = text.trim();
  const fence = body.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) body = fence[1].trim();
  const start = body.indexOf("{");
  const end = body.lastIndexOf("}");
  if (start !== -1 && end > start) body = body.slice(start, end + 1);
  return JSON.parse(body);
}

function toNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string") {
    const match = value.match(/-?\d+(?:\.\d+)?/);
    if (match) {
      const n = Number(match[0]);
      if (Number.isFinite(n)) return n;
    }
  }
  return null;
}

function toBool(value: unknown): boolean {
  if (typeof value === "boolean") return value;
  if (typeof value === "number") return value !== 0;
  if (typeof value === "string") {
    return /^(true|yes|pass|passed|ok|met|1)$/i.test(value.trim());
  }
  return false;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function normalizeChecks(value: unknown, expected: string[]): CheckResult[] {
  if (!Array.isArray(value)) {
    return expected.map((check) => ({ check, pass: false, note: "Not evaluated" }));
  }
  const returned = value
    .map((item) => {
      if (typeof item === "string") {
        return { check: item, pass: false, note: "" };
      }
      const parsed = LooseCheck.safeParse(item);
      if (!parsed.success) return null;
      const data = parsed.data;
      return {
        check: (data.check ?? data.name ?? "").trim(),
        pass: toBool(data.pass ?? data.passed),
        note: (data.note ?? data.reason ?? "").trim(),
      };
    })
    .filter((item): item is CheckResult => item !== null);

  if (!expected.length) return returned;

  // Keep the dataset's check list as the source of truth, in its order.
  return expected.map((check, index) => {
    const match =
      returned.find((r) => r.check.toLowerCase() === check.toLowerCase()) ??
      returned.find((r) => r.check && check.toLowerCase().includes(r.check.toLowerCase())) ??
      returned[index];
    if (!match) return { check, pass: false, note: "Not evaluated" };
    return { check, pass: match.pass, note: match.note };
  });
}

function normalizeCriteria(
  value: unknown,
  expected: Criterion[],
  maxMarks: number,
): CriterionScore[] {
  if (!Array.isArray(value) || !value.length) return [];

  const returned = value
    .map((item) => {
      if (typeof item === "string") return null;
      const parsed = LooseCriterion.safeParse(item);
      if (!parsed.success) return null;
      const data = parsed.data;
      const label = (data.criterion ?? data.label ?? data.name ?? "").trim();
      const marks = toNumber(data.marks ?? data.score ?? data.points);
      if (!label || marks === null) return null;
      return {
        label,
        marks,
        note: (data.note ?? data.reason ?? "").trim(),
      };
    })
    .filter((item): item is CriterionScore => item !== null);

  if (!returned.length) return [];

  const capOf = (label: string): number => {
    const hit =
      expected.find((c) => c.label.toLowerCase() === label.toLowerCase()) ??
      expected.find((c) => c.label && label.toLowerCase().includes(c.label.toLowerCase()));
    return hit?.marks ?? maxMarks;
  };

  const ordered = expected.length
    ? expected
        .map((criterion) => {
          const hit =
            returned.find((r) => r.label.toLowerCase() === criterion.label.toLowerCase()) ??
            returned.find((r) => r.label && criterion.label.toLowerCase().includes(r.label.toLowerCase()));
          return hit ? { ...hit, label: criterion.label } : null;
        })
        .filter((item): item is CriterionScore => item !== null)
    : returned;

  return ordered
    .map((criterion) => ({
      label: criterion.label,
      marks: round2(Math.max(0, Math.min(capOf(criterion.label), criterion.marks))),
      note: criterion.note,
    }))
    .slice(0, 30);
}

export function parseGrade(
  text: string,
  maxMarks: number,
  expectedChecks: string[],
  expectedCriteria: Criterion[] = [],
): ParsedGrade {
  let data: z.infer<typeof LooseOutput> | null = null;

  try {
    const parsed = LooseOutput.safeParse(extractJson(text));
    if (parsed.success) data = parsed.data;
  } catch {
    data = null;
  }

  const criteria = normalizeCriteria(data?.criteria, expectedCriteria, maxMarks);
  let marks = toNumber(data?.marks ?? data?.score);
  let reason = (data?.reason ?? data?.feedback ?? data?.explanation ?? "").trim();

  if (marks === null && criteria.length) {
    marks = criteria.reduce((sum, c) => sum + c.marks, 0);
  }
  if (marks === null) {
    // Last resort: pull a score out of free text.
    const match = text.match(/(?:marks?|score)\s*(?:awarded)?\s*[:=]\s*"?(\d+(?:\.\d+)?)/i);
    if (match) marks = Number(match[1]);
  }
  if (!reason) {
    const match = text.match(/"reason"\s*:\s*"([\s\S]*?)"/i);
    reason = match ? match[1].trim() : "";
  }

  if (marks === null) {
    throw new Error("The model did not return a parseable marks value.");
  }

  const clamped = Math.max(0, Math.min(maxMarks, round2(marks)));
  return {
    marks: clamped,
    criteria,
    checks: normalizeChecks(data?.checks, expectedChecks),
    reason: reason || "(no reason given)",
  };
}
