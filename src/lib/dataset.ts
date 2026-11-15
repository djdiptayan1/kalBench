import { resolveKind } from "./kinds";
import type { CaseRow, Criterion } from "./types";

type RawRecord = Record<string, unknown>;

const ALIASES: Record<string, string[]> = {
  case_id: ["case", "caseid", "id", "row_id", "sample_id"],
  question_id: ["qid", "q_id", "questionid", "question_no", "item_id"],
  question_type: ["type", "question_type", "qtype", "kind", "question_kind"],
  question: ["prompt", "question_text", "query", "task", "problem"],
  max_marks: ["maxmarks", "max", "total_marks", "marks_available", "out_of", "maximum_marks"],
  rubric: ["rubric_text", "criteria", "marking_scheme", "marking_rubric", "grading_rubric"],
  criteria: ["weighted_criteria", "criterion", "rubric_criteria"],
  checks: ["check", "checks_list", "assertions", "requirements"],
  reference_answer: ["reference", "gold_answer", "expected_answer", "ideal_answer", "model_answer_ref"],
  candidate_id: ["answer_id", "student_id", "response_id", "submission_id", "candidate"],
  candidate_answer: ["answer", "response", "student_answer", "submission", "candidate_response"],
  author_marks: ["human_marks", "marks", "awarded_marks", "author_score", "human_score", "score"],
  author_reason: ["human_reason", "reason", "grader_reason", "comment", "feedback", "author_comment"],
};

export function normHeader(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

function normalizeRecord(record: RawRecord): RawRecord {
  const out: RawRecord = {};
  for (const [key, value] of Object.entries(record)) {
    const norm = normHeader(key);
    if (norm) out[norm] = value;
  }
  return out;
}

function pick(record: RawRecord, field: string): unknown {
  const keys = [field, ...(ALIASES[field] ?? [])];
  for (const key of keys) {
    const value = record[key];
    if (value === undefined || value === null) continue;
    if (typeof value === "string" && value.trim() === "") continue;
    return value;
  }
  return undefined;
}

export function asText(value: unknown): string {
  if (value === undefined || value === null) return "";
  if (Array.isArray(value)) return value.map((v) => asText(v)).filter(Boolean).join("\n");
  if (typeof value === "object") {
    if (value instanceof Date) return value.toISOString().slice(0, 10);
    return JSON.stringify(value);
  }
  return String(value).trim();
}

function asNumber(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  const text = asText(value).replace(/,/g, "").match(/-?\d+(?:\.\d+)?/);
  if (!text) return null;
  const n = Number(text[0]);
  return Number.isFinite(n) ? n : null;
}

/** Split a cell into lines only. Keeps "Label | 10" intact for criteria. */
function splitLines(raw: unknown): string[] {
  return asText(raw)
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, "").trim())
    .filter(Boolean);
}

/** Split a cell into lines. Supports newlines and pipes; strips list markers. */
export function splitList(raw: unknown): string[] {
  return asText(raw)
    .split(/\r?\n|\|/)
    .map((line) => line.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, "").trim())
    .filter(Boolean);
}

/**
 * Parse explicit weighted criteria. Accepted per line:
 *   "Visual hierarchy | 10"
 *   "Visual hierarchy (10)"
 *   "Visual hierarchy — 10 marks"
 * Deliberately conservative: a line without a trailing mark count still
 * becomes a criterion with `marks: null`.
 */
export function parseCriteria(raw: unknown): Criterion[] {
  return splitLines(raw)
    .map((line) => {
      const withPipe = line.match(/^(.*?)\s*\|\s*(\d+(?:\.\d+)?)\s*$/);
      if (withPipe) {
        return { label: withPipe[1].trim(), marks: Number(withPipe[2]) };
      }
      const trailing = line.match(
        /^(.*?)[\s(—–-]+(\d+(?:\.\d+)?)\s*(?:marks?|pts?|points?)?\)?\s*$/i,
      );
      if (trailing) {
        return { label: trailing[1].replace(/[\s(—–-]+$/, "").trim(), marks: Number(trailing[2]) };
      }
      return { label: line.trim(), marks: null };
    })
    .filter((criterion) => criterion.label);
}

export type NormalizeResult = {
  rows: CaseRow[];
  warnings: string[];
};

export function normalizeRecords(input: RawRecord[], limit = 2000): NormalizeResult {
  const records = input.map(normalizeRecord).slice(0, limit);
  const rows: CaseRow[] = [];
  const warnings: string[] = [];
  let skipped = 0;
  let missingAuthor = 0;
  let defaultedMax = 0;
  let missingRubric = 0;
  let criteriaMismatch = 0;

  records.forEach((record, index) => {
    const question = asText(pick(record, "question"));
    const answer = asText(pick(record, "candidate_answer"));
    if (!question || !answer) {
      skipped += 1;
      return;
    }

    const maxRaw = asNumber(pick(record, "max_marks"));
    let maxMarks = maxRaw ?? 10;
    if (maxRaw === null || maxRaw <= 0) {
      defaultedMax += 1;
      maxMarks = maxRaw && maxRaw > 0 ? maxRaw : 10;
    }

    const authorMarks = asNumber(pick(record, "author_marks"));
    if (authorMarks === null) missingAuthor += 1;

    const caseId = asText(pick(record, "case_id")) || `case-${index + 1}`;
    const rubric = asText(pick(record, "rubric"));
    if (!rubric) missingRubric += 1;

    const criteria = parseCriteria(pick(record, "criteria"));
    const criteriaTotal = criteria.reduce((sum, c) => sum + (c.marks ?? 0), 0);
    if (criteria.length && criteriaTotal > 0 && Math.abs(criteriaTotal - maxMarks) > 0.001) {
      criteriaMismatch += 1;
    }

    const kind = resolveKind(asText(pick(record, "question_type")), rubric, answer);

    rows.push({
      row: rows.length,
      caseId,
      questionId: asText(pick(record, "question_id")) || caseId,
      kind,
      question,
      maxMarks,
      rubric,
      criteria,
      checks: splitList(pick(record, "checks")),
      referenceAnswer: asText(pick(record, "reference_answer")),
      candidateId: asText(pick(record, "candidate_id")) || `answer-${index + 1}`,
      candidateAnswer: answer,
      authorMarks,
      authorReason: asText(pick(record, "author_reason")),
    });
  });

  if (skipped) warnings.push(`${skipped} row${skipped === 1 ? "" : "s"} skipped — question or candidate answer was empty.`);
  if (missingAuthor) warnings.push(`${missingAuthor} row${missingAuthor === 1 ? "" : "s"} have no author_marks — agreement metrics skip them.`);
  if (defaultedMax) warnings.push(`${defaultedMax} row${defaultedMax === 1 ? "" : "s"} had no usable max_marks — defaulted to 10.`);
  if (missingRubric) warnings.push(`${missingRubric} row${missingRubric === 1 ? "" : "s"} have no rubric — models grade on overall correctness.`);
  if (criteriaMismatch) warnings.push(`${criteriaMismatch} row${criteriaMismatch === 1 ? "" : "s"} have criteria that do not add up to max_marks — the total is still used for comparison.`);

  return { rows, warnings };
}
