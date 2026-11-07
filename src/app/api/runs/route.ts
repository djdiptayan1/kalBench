import { NextResponse } from "next/server";
import { db } from "@/db";
import { items, runs } from "@/db/schema";

export const runtime = "nodejs";

const MAX_ITEMS = 200;
const MAX_TOTAL_CHARS = 40 * 1024 * 1024;

type IncomingItem = {
  filename?: unknown;
  mime?: unknown;
  kind?: unknown;
  size?: unknown;
  data?: unknown;
};

export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as {
    name?: string;
    prompt?: string;
    models?: unknown;
    items?: IncomingItem[];
  } | null;

  if (!body || typeof body.prompt !== "string" || !body.prompt.trim()) {
    return NextResponse.json(
      { error: "prompt is required" },
      { status: 400 },
    );
  }
  const models = Array.isArray(body.models)
    ? body.models.filter((m): m is string => typeof m === "string" && m.includes(":"))
    : [];
  if (!models.length) {
    return NextResponse.json(
      { error: "at least one model in provider:id form is required" },
      { status: 400 },
    );
  }
  if (models.length > 12) {
    return NextResponse.json({ error: "max 12 models per run" }, { status: 400 });
  }
  const raw = Array.isArray(body.items) ? body.items : [];
  if (!raw.length) {
    return NextResponse.json({ error: "at least one file is required" }, { status: 400 });
  }
  if (raw.length > MAX_ITEMS) {
    return NextResponse.json(
      { error: `max ${MAX_ITEMS} files per run (split the dataset)` },
      { status: 400 },
    );
  }

  const rows = raw.map((it, i) => ({
    filename: String(it.filename ?? `item-${i + 1}`),
    mime: String(it.mime ?? "text/plain"),
    kind: String(it.kind ?? "text"),
    size: Number(it.size ?? 0) | 0,
    data: String(it.data ?? ""),
  }));
  const total = rows.reduce((acc, r) => acc + r.data.length, 0);
  if (total > MAX_TOTAL_CHARS) {
    return NextResponse.json(
      { error: "dataset too large for a single upload; split into multiple runs or self-host" },
      { status: 413 },
    );
  }

  const [runRow] = await db
    .insert(runs)
    .values({
      name: body.name?.trim() || "bench",
      prompt: body.prompt.trim(),
      models,
    })
    .returning();

  await db.insert(items).values(rows.map((r) => ({ ...r, runId: runRow.id })));

  return NextResponse.json({ runId: runRow.id });
}
