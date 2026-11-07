import { NextResponse } from "next/server";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { cells, items, runs } from "@/db/schema";
import { toResultCell } from "@/lib/serialize";
import type { ItemKind } from "@/lib/types";

export const runtime = "nodejs";

async function loadRunDetail(id: number) {
  const [runRow] = await db.select().from(runs).where(eq(runs.id, id));
  if (!runRow) return null;
  const [itemRows, cellRows] = await Promise.all([
    db.select().from(items).where(eq(items.runId, id)).orderBy(asc(items.id)),
    db.select().from(cells).where(eq(cells.runId, id)),
  ]);
  return {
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
}

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ runId: string }> },
) {
  const { runId } = await params;
  const id = Number(runId);
  if (!Number.isInteger(id) || id <= 0) {
    return NextResponse.json({ error: "bad id" }, { status: 400 });
  }
  try {
    const detail = await loadRunDetail(id);
    if (!detail) return NextResponse.json({ error: "not found" }, { status: 404 });
    return NextResponse.json(detail);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "database error" },
      { status: 500 },
    );
  }
}

export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ runId: string }> },
) {
  const { runId } = await params;
  const id = Number(runId);
  if (!Number.isInteger(id) || id <= 0) {
    return NextResponse.json({ error: "bad id" }, { status: 400 });
  }
  await db.delete(runs).where(eq(runs.id, id));
  return NextResponse.json({ ok: true });
}
