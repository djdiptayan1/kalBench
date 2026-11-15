export type ProviderId = "openai" | "gemini" | "openrouter" | "keyproxy" | "litellm";

export type ProviderConfig = {
  apiKey: string;
  baseURL: string;
};

export type ProvidersState = Partial<Record<ProviderId, ProviderConfig>>;

export type ModelInfo = {
  provider: ProviderId;
  /** Model id as the provider expects it. */
  id: string;
  label: string;
  /** USD per 1M input tokens, when known. */
  inputPrice: number | null;
  /** USD per 1M output tokens, when known. */
  outputPrice: number | null;
  contextWindow: number | null;
};

/**
 * Question kinds that actually exist in the authoring bank. Grouped into four
 * families in the UI so colour stays meaningful rather than decorative.
 */
export type QuestionKind =
  | "subjective"
  | "video"
  | "audio"
  | "signal"
  | "logo"
  | "file_upload"
  | "project_artifact"
  | "programming_sf"
  | "programming_mf"
  | "db"
  | "reading_comprehension"
  | "mcq"
  | "fill_in_the_blanks"
  | "other";

/** A weighted rubric line: "Visual hierarchy | 10". */
export type Criterion = {
  label: string;
  marks: number | null;
};

/** What a model reported for one criterion. */
export type CriterionScore = {
  label: string;
  marks: number;
  note: string;
};

export type CaseRow = {
  /** Stable index inside the dataset. */
  row: number;
  caseId: string;
  questionId: string;
  /** Question family, from the dataset or inferred from the rubric. */
  kind: QuestionKind;
  question: string;
  maxMarks: number;
  rubric: string;
  /** Optional weighted criteria. When present, models score each one. */
  criteria: Criterion[];
  /** Verifiable assertions; one per line in the sheet. */
  checks: string[];
  referenceAnswer: string;
  candidateId: string;
  candidateAnswer: string;
  authorMarks: number | null;
  authorReason: string;
};

export type CheckResult = {
  check: string;
  pass: boolean;
  note: string;
};

export type GradeCell = {
  status: "ok" | "error";
  marks: number | null;
  criteria: CriterionScore[];
  checks: CheckResult[];
  reason: string | null;
  latencyMs: number;
  gatewayOverheadMs?: number | null;
  inputTokens: number | null;
  outputTokens: number | null;
  costUsd: number | null;
  error: string | null;
  raw?: string | null;
};

export type Dataset = {
  name: string;
  rows: CaseRow[];
};

/** One question with every candidate answer that belongs to it. */
export type QuestionGroup = {
  questionId: string;
  kind: QuestionKind;
  question: string;
  maxMarks: number;
  rubric: string;
  criteria: Criterion[];
  checks: string[];
  referenceAnswer: string;
  rows: CaseRow[];
};
