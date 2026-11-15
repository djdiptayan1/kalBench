import type { QuestionGroup, QuestionKind } from "./types";

export type KindFamily = "written" | "media" | "artifact" | "code" | "objective" | "other";

export type KindMeta = {
  id: QuestionKind;
  label: string;
  /** 3-4 characters for dense table cells. */
  short: string;
  family: KindFamily;
  /** What the candidate answer column actually holds. */
  answerLabel: string;
  aliases: string[];
};

const KINDS: KindMeta[] = [
  {
    id: "subjective",
    label: "Subjective",
    short: "SUBJ",
    family: "written",
    answerLabel: "Candidate answer",
    aliases: ["subjective", "descriptive", "long_answer", "essay", "text"],
  },
  {
    id: "video",
    label: "Video",
    short: "VID",
    family: "media",
    answerLabel: "Transcript",
    aliases: ["video", "video_response", "recording"],
  },
  {
    id: "audio",
    label: "Audio",
    short: "AUD",
    family: "media",
    answerLabel: "Transcript",
    aliases: ["audio", "speaking", "speech"],
  },
  {
    id: "signal",
    label: "Signal",
    short: "SIG",
    family: "media",
    answerLabel: "Signal response",
    aliases: ["signal", "signals"],
  },
  {
    id: "logo",
    label: "Logo",
    short: "LOGO",
    family: "media",
    answerLabel: "Submission",
    aliases: ["logo", "logo_design"],
  },
  {
    id: "file_upload",
    label: "File upload",
    short: "FILE",
    family: "artifact",
    answerLabel: "Submission",
    aliases: ["file_upload", "file", "upload", "design", "figma", "document"],
  },
  {
    id: "project_artifact",
    label: "Project artifact",
    short: "PROJ",
    family: "artifact",
    answerLabel: "Artifact",
    aliases: ["project_artifact", "project", "artifact"],
  },
  {
    id: "programming_sf",
    label: "Programming · single file",
    short: "PSF",
    family: "code",
    answerLabel: "Code",
    aliases: ["programming_sf", "psf", "programming", "code", "single_file", "programming_single_file"],
  },
  {
    id: "programming_mf",
    label: "Programming · multi file",
    short: "PMF",
    family: "code",
    answerLabel: "Code",
    aliases: ["programming_mf", "pmf", "multi_file", "programming_multi_file"],
  },
  {
    id: "db",
    label: "Database",
    short: "DB",
    family: "code",
    answerLabel: "SQL",
    aliases: ["db", "database", "sql"],
  },
  {
    id: "reading_comprehension",
    label: "Reading comprehension",
    short: "READ",
    family: "objective",
    answerLabel: "Answer",
    aliases: ["reading_comprehension", "reading", "comprehension"],
  },
  {
    id: "mcq",
    label: "Multiple choice",
    short: "MCQ",
    family: "objective",
    answerLabel: "Answer",
    aliases: ["mcq", "multiple_choice", "objective"],
  },
  {
    id: "fill_in_the_blanks",
    label: "Fill in the blanks",
    short: "FILL",
    family: "objective",
    answerLabel: "Answer",
    aliases: ["fill_in_the_blanks", "fill_in_blanks", "blank", "cloze"],
  },
  {
    id: "other",
    label: "Question",
    short: "Q",
    family: "other",
    answerLabel: "Candidate answer",
    aliases: ["other", "unknown", "general"],
  },
];

export const QUESTION_KINDS = KINDS;

const BY_ID = new Map(KINDS.map((k) => [k.id, k]));
const BY_ALIAS = new Map<string, KindMeta>();
for (const kind of KINDS) {
  for (const alias of kind.aliases) BY_ALIAS.set(alias, kind);
}

export function kindMeta(kind: QuestionKind): KindMeta {
  return BY_ID.get(kind) ?? BY_ID.get("other")!;
}

function norm(value: string): string {
  return value.trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
}

/**
 * Resolve a dataset's question type. Explicit values win. When absent we only
 * infer from unambiguous evidence; guessing from prose would mislabel rows.
 */
export function resolveKind(raw: string, rubric = "", answer = ""): QuestionKind {
  const value = norm(raw);
  if (value) {
    const exact = BY_ALIAS.get(value);
    if (exact) return exact.id;
    for (const [alias, kind] of BY_ALIAS) {
      if (alias.length >= 3 && value.includes(alias)) return kind.id;
    }
  }
  const haystack = `${rubric}\n${answer}`.toLowerCase();
  if (/```|\bfunction\b|\bclass \w+|test case/.test(haystack) && /points|marks/.test(haystack)) {
    return "programming_sf";
  }
  if (/^(select|with|create table|insert into)\b/im.test(answer)) return "db";
  if (/transcript|speaker \d|\[?\d{1,2}:\d{2}\]?/i.test(answer) && answer.length < 6000) return "video";
  return "other";
}

export function groupByQuestion(rows: QuestionGroup["rows"]): QuestionGroup[] {
  const groups = new Map<string, QuestionGroup>();
  for (const row of rows) {
    const existing = groups.get(row.questionId);
    if (existing) {
      existing.rows.push(row);
      continue;
    }
    groups.set(row.questionId, {
      questionId: row.questionId,
      kind: row.kind,
      question: row.question,
      maxMarks: row.maxMarks,
      rubric: row.rubric,
      criteria: row.criteria,
      checks: row.checks,
      referenceAnswer: row.referenceAnswer,
      rows: [row],
    });
  }
  return Array.from(groups.values());
}

/** How much of the mark range a delta represents, so 1 mark on 5 and 1 on 100 compare fairly. */
export function deltaShare(delta: number, maxMarks: number): number {
  if (!Number.isFinite(maxMarks) || maxMarks <= 0) return 0;
  return Math.abs(delta) / maxMarks;
}
