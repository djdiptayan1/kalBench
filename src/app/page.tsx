import Link from "next/link";
import { count, desc } from "drizzle-orm";
import { db } from "@/db";
import { items, runs } from "@/db/schema";
import { RunEditor } from "@/components/run-editor";
import DbHint from "./setup-hint";

export const dynamic = "force-dynamic";

export default async function Home() {
  let list: Array<{
    id: number;
    name: string;
    models: string[];
    createdAt: Date;
    files: number;
  }>;
  try {
    const [runRows, countRows] = await Promise.all([
      db.select().from(runs).orderBy(desc(runs.id)).limit(50),
      db.select({ runId: items.runId, files: count() }).from(items).groupBy(items.runId),
    ]);
    const counts = new Map(countRows.map((r) => [r.runId, Number(r.files)]));
    list = runRows.map((r) => ({
      id: r.id,
      name: r.name,
      models: r.models ?? [],
      createdAt: r.createdAt,
      files: counts.get(r.id) ?? 0,
    }));
  } catch {
    return <DbHint />;
  }

  return (
    <div>
      <h1 className="mb-3 text-sm font-semibold uppercase tracking-wide text-neutral-500">
        New run
      </h1>
      <RunEditor />

      <h2 className="mb-2 mt-10 text-sm font-semibold uppercase tracking-wide text-neutral-500">
        Past runs
      </h2>
      {list.length === 0 ? (
        <p className="text-sm text-neutral-400">No runs yet — create the first one above.</p>
      ) : (
        <ul className="divide-y divide-neutral-100 overflow-hidden rounded-xl border border-neutral-200 bg-white shadow-sm">
          {list.map((r) => (
            <li key={r.id} className="flex items-center gap-3 px-4 py-3 text-sm hover:bg-neutral-50">
              <Link href={`/runs/${r.id}`} className="font-medium text-neutral-900 hover:underline">
                {r.name}
              </Link>
              <span className="text-xs text-neutral-400">
                {r.files} files · {r.models.length} models
              </span>
              <span className="ml-auto text-xs text-neutral-400">
                {r.createdAt.toLocaleDateString("en-GB", {
                  day: "2-digit",
                  month: "short",
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </span>
              <span className="hidden max-w-40 truncate font-mono text-[10px] text-neutral-300 sm:block">
                {r.models.join(" · ")}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
