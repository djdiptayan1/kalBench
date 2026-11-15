import { buildExport } from "@/lib/xlsx";
import type { CaseRow, GradeCell, ModelInfo } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 60;

type Body = {
  rows?: unknown;
  models?: unknown;
  results?: unknown;
};

export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as Body | null;
  const rows = Array.isArray(body?.rows) ? (body.rows as CaseRow[]) : [];
  const models = Array.isArray(body?.models) ? (body.models as ModelInfo[]) : [];
  const results =
    body?.results && typeof body.results === "object"
      ? (body.results as Record<string, GradeCell>)
      : {};

  if (!rows.length || !models.length) {
    return Response.json({ error: "Nothing to export yet." }, { status: 400 });
  }
  if (!Object.keys(results).length) {
    return Response.json({ error: "No gradings to export yet." }, { status: 400 });
  }

  try {
    const buffer = await buildExport({ rows, models, results });
    return new Response(new Uint8Array(buffer), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": 'attachment; filename="kalBench-results.xlsx"',
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : "Could not build the workbook." },
      { status: 500 },
    );
  }
}
