import { generateText } from "ai";
import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { cells as cellsTable, items as itemsTable, runs as runsTable } from "@/db/schema";
import { envKeyCandidates, providerOf } from "@/lib/models";
import { buildMessages } from "@/lib/parts";
import { createModel } from "@/lib/provider";
import { toResultCell } from "@/lib/serialize";
import type { GenerateBody, ItemKind } from "@/lib/types";

export const runtime = "nodejs";
// Vercel: raise to 300 on Pro if you use slow reasoning models.
export const maxDuration = 60;

export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as GenerateBody | null;
  if (
    !body ||
    !Number.isInteger(body.runId) ||
    !Number.isInteger(body.itemId) ||
    typeof body.model !== "string"
  ) {
    return NextResponse.json({ error: "runId, itemId and model are required" }, { status: 400 });
  }

  const provider = providerOf(body.model);

  try {
    const [item] = await db
      .select()
      .from(itemsTable)
      .where(and(eq(itemsTable.id, body.itemId), eq(itemsTable.runId, body.runId)));
    if (!item) return NextResponse.json({ error: "item not found" }, { status: 404 });
    const [run] = await db
      .select({ prompt: runsTable.prompt })
      .from(runsTable)
      .where(eq(runsTable.id, body.runId));
    if (!run) return NextResponse.json({ error: "run not found" }, { status: 404 });

    const apiKey =
      body.keys?.[provider] ||
      envKeyCandidates(provider)
        .map((name) => process.env[name])
        .find((v) => typeof v === "string" && v.length > 0) ||
      undefined;

    const persist = async (values: {
      status: "ok" | "error";
      output: string | null;
      inputTokens: number | null;
      outputTokens: number | null;
      latencyMs: number | null;
      error: string | null;
    }) => {
      const [row] = await db
        .insert(cellsTable)
        .values({
          runId: body.runId,
          itemId: body.itemId,
          model: body.model,
          updatedAt: new Date(),
          ...values,
        })
        .onConflictDoUpdate({
          target: [cellsTable.runId, cellsTable.itemId, cellsTable.model],
          set: { ...values, updatedAt: new Date() },
        })
        .returning();
      return toResultCell(row);
    };

    if (envKeyCandidates(provider).length > 0 && !apiKey && provider !== "custom") {
      const cell = await persist({
        status: "error",
        output: null,
        inputTokens: null,
        outputTokens: null,
        latencyMs: null,
        error: `No API key for '${provider}' — paste it in the UI or set ${
          envKeyCandidates(provider)[0]
        } on the server.`,
      });
      return NextResponse.json({ cell });
    }

    try {
      const model = createModel(body.model, { apiKey, baseURL: body.baseURL });
      const messages = buildMessages(run.prompt, {
        filename: item.filename,
        mime: item.mime,
        kind: item.kind as ItemKind,
        data: item.data,
      });
      const t0 = Date.now();
      const result = await generateText({ model, messages });
      const cell = await persist({
        status: "ok",
        output: result.text,
        inputTokens: result.usage?.inputTokens ?? null,
        outputTokens: result.usage?.outputTokens ?? null,
        latencyMs: Date.now() - t0,
        error: null,
      });
      return NextResponse.json({ cell });
    } catch (err) {
      const cell = await persist({
        status: "error",
        output: null,
        inputTokens: null,
        outputTokens: null,
        latencyMs: null,
        error: err instanceof Error ? err.message : String(err),
      });
      return NextResponse.json({ cell });
    }
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "unexpected server error" },
      { status: 500 },
    );
  }
}
