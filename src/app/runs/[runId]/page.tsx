import { asc, eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { db } from "@/db";
import { cells, items, runs } from "@/db/schema";
import { ResultsView } from "@/components/results-view";
import { toResultCell } from "@/lib/serialize";
import type { ItemKind, RunDetail } from "@/lib/types";
import DbHint from "../../setup-hint";

export const dynamic = "force-dynamic";

export default async function RunPage(props: {
  params: Promise<{ runId: string }>;
  searchParams: Promise<{ autostart?: string }>;
}) {
  const { runId } = await props.params;
  const { autostart } = await props.searchParams;
  const id = Number(runId);
  if (!Number.isInteger(id) || id <= 0) notFound();

  let detail: RunDetail;
  try {
    const [runRow] = await db.select().from(runs).where(eq(runs.id, id));
    if (!runRow) notFound();
    const [itemRows, cellRows] = await Promise.all([
      db.select().from(items).where(eq(items.runId, id)).orderBy(asc(items.id)),
      db.select().from(cells).where(eq(cells.runId, id)),
    ]);
    detail = {
      run: {
        id: runRow.id,
        name: runRow.name,
        prompt: runRow.prompt,
        models: runRow.models ?? [],
        createdAt: runRow.createdAt.toISOString(),
      },
      items: itemRows.map((r) => ({
        id: r.id,
        runId: r.runId,
        filename: r.filename,
        mime: r.mime,
        kind: r.kind as ItemKind,
        size: r.size,
      })),
      cells: cellRows.map(toResultCell),
    };
  } catch {
    return <DbHint />;
  }

  return <ResultsView initial={detail} autostart={autostart === "1"} />;
}
