import { generateText } from "ai";
import { createModel } from "@/lib/ai";
import { GRADE_SYSTEM, buildGradePrompt, parseGrade } from "@/lib/grade";
import { resolveKind } from "@/lib/kinds";
import { PROVIDERS } from "@/lib/providers";
import type { CaseRow, GradeCell, ProviderConfig, ProviderId } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 120;

type Body = {
  provider?: string;
  apiKey?: string;
  baseURL?: string;
  model?: string;
  input?: Partial<CaseRow>;
};

function clampText(value: string, max = 500): string {
  const trimmed = value.trim();
  return trimmed.length > max ? `${trimmed.slice(0, max)}…` : trimmed;
}

export async function POST(req: Request) {
  const started = Date.now();
  const body = (await req.json().catch(() => null)) as Body | null;

  const provider = body?.provider;
  if (typeof provider !== "string" || !PROVIDERS.some((p) => p.id === provider)) {
    return Response.json({ error: "Unknown provider." }, { status: 400 });
  }
  const modelId = typeof body?.model === "string" ? body.model.trim() : "";
  if (!modelId) {
    return Response.json({ error: "A model id is required." }, { status: 400 });
  }

  const input = body?.input ?? {};
  const question = typeof input.question === "string" ? input.question : "";
  const candidateAnswer =
    typeof input.candidateAnswer === "string" ? input.candidateAnswer : "";
  const maxMarks = Number(input.maxMarks);

  if (!question.trim() || !candidateAnswer.trim() || !Number.isFinite(maxMarks) || maxMarks <= 0) {
    return Response.json(
      { error: "input needs question, candidateAnswer and a positive maxMarks." },
      { status: 400 },
    );
  }

  const rubric = typeof input.rubric === "string" ? input.rubric : "";
  const row: CaseRow = {
    row: Number(input.row) || 0,
    caseId: input.caseId ?? "",
    questionId: input.questionId ?? "",
    kind: resolveKind(typeof input.kind === "string" ? input.kind : "", rubric, candidateAnswer),
    question,
    maxMarks,
    rubric,
    criteria: Array.isArray(input.criteria)
      ? input.criteria
          .filter((c) => c && typeof c.label === "string")
          .map((c) => ({
            label: c.label,
            marks: Number.isFinite(Number(c.marks)) ? Number(c.marks) : null,
          }))
          .slice(0, 30)
      : [],
    checks: Array.isArray(input.checks)
      ? input.checks.filter((c): c is string => typeof c === "string" && Boolean(c.trim())).slice(0, 40)
      : [],
    referenceAnswer: input.referenceAnswer ?? "",
    candidateId: input.candidateId ?? "",
    candidateAnswer,
    authorMarks: input.authorMarks ?? null,
    authorReason: input.authorReason ?? "",
  };

  const cfg: ProviderConfig = {
    apiKey: typeof body?.apiKey === "string" ? body.apiKey : "",
    baseURL: typeof body?.baseURL === "string" ? body.baseURL : "",
  };
  if (provider === "litellm" && !/^https?:\/\//i.test(cfg.baseURL.trim())) {
    return Response.json({ error: "Enter your LiteLLM gateway HTTP(S) base URL under Providers." }, { status: 400 });
  }

  if (!cfg.apiKey && provider !== "openrouter") {
    return Response.json(
      {
        cell: {
          status: "error",
          marks: null,
          criteria: [],
          checks: [],
          reason: null,
          latencyMs: Date.now() - started,
          inputTokens: null,
          outputTokens: null,
          costUsd: null,
          error: `No API key for ${provider}. Add one under Providers.`,
        } satisfies GradeCell,
      },
      { status: 200 },
    );
  }

  try {
    const model = createModel(provider as ProviderId, modelId, cfg);
    const t0 = Date.now();
    const result = await generateText({
      model,
      system: GRADE_SYSTEM,
      prompt: buildGradePrompt(row),
      temperature: 0,
      maxOutputTokens: 2400,
      maxRetries: 1,
      abortSignal: AbortSignal.timeout(90_000),
    });
    const latencyMs = Date.now() - t0;

    const headerNumber = (name: string): number | null => {
      const value = result.response.headers?.[name];
      if (!value?.trim()) return null;
      const number = Number(value);
      return Number.isFinite(number) && number >= 0 ? number : null;
    };
    const cell: GradeCell = {
      status: "ok",
      marks: null,
      criteria: [],
      checks: [],
      reason: null,
      latencyMs,
      gatewayOverheadMs: provider === "litellm" ? headerNumber("x-litellm-overhead-duration-ms") : null,
      inputTokens: result.usage?.inputTokens ?? null,
      outputTokens: result.usage?.outputTokens ?? null,
      costUsd: provider === "litellm" ? headerNumber("x-litellm-response-cost") : null,
      error: null,
      raw: result.text.slice(0, 4000),
    };
    try {
      const parsed = parseGrade(result.text, maxMarks, row.checks, row.criteria);
      Object.assign(cell, parsed);
    } catch (error) {
      cell.status = "error";
      cell.error = clampText(error instanceof Error ? error.message : "Invalid grading response.");
    }
    return Response.json({ cell });
  } catch (err) {
    const message =
      err instanceof Error
        ? err.name === "TimeoutError" || err.name === "AbortError"
          ? "The model took longer than 90s and was aborted."
          : err.message
        : "The grading call failed.";
    const cell: GradeCell = {
      status: "error",
      marks: null,
      criteria: [],
      checks: [],
      reason: null,
      latencyMs: Date.now() - started,
      inputTokens: null,
      outputTokens: null,
      costUsd: null,
      error: clampText(message),
    };
    return Response.json({ cell });
  }
}
