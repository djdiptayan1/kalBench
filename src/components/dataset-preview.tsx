import { KindChip } from "@/components/kind";
import { formatMarks } from "@/lib/providers";
import type { CaseRow } from "@/lib/types";

/**
 * A compact read of the parsed sheet. This is the "did it parse my file
 * correctly?" screen: ids, type, question, candidate and the author mark.
 */
export function DatasetPreview({ rows }: { rows: CaseRow[] }) {
  return (
    <div className="overflow-hidden rounded-card border border-line bg-bg">
      <div className="flex items-center gap-2 border-b border-line px-3.5 py-2">
        <span className="text-[12.5px] font-medium">Cases</span>
        <span className="text-[12px] text-ink-mute">
          {rows.length} row{rows.length === 1 ? "" : "s"} · one per candidate answer
        </span>
      </div>
      <div className="max-h-[300px] overflow-auto">
        <table className="w-full border-collapse text-left">
          <thead>
            <tr className="border-b border-line text-[11.5px] font-medium text-ink-mute">
              <th scope="col" className="sticky top-0 z-10 bg-panel px-3 py-1.5">
                Case
              </th>
              <th scope="col" className="sticky top-0 z-10 w-[92px] bg-panel px-3 py-1.5">
                Type
              </th>
              <th scope="col" className="sticky top-0 z-10 min-w-[280px] bg-panel px-3 py-1.5">
                Question
              </th>
              <th scope="col" className="sticky top-0 z-10 w-[130px] bg-panel px-3 py-1.5">
                Candidate
              </th>
              <th scope="col" className="sticky top-0 z-10 w-[92px] bg-panel px-3 py-1.5 text-right">
                Author
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.row} className="border-b border-line last:border-0 hover:bg-panel/60">
                <td className="px-3 py-2 align-top">
                  <div className="font-mono text-[11.5px] text-ink">{row.caseId}</div>
                  {row.questionId !== row.caseId ? (
                    <div className="font-mono text-[11px] text-ink-mute">{row.questionId}</div>
                  ) : null}
                </td>
                <td className="px-3 py-2 align-top">
                  <KindChip kind={row.kind} />
                </td>
                <td className="max-w-[520px] px-3 py-2 align-top">
                  <p className="line-clamp-2 text-[12.5px] leading-[1.5] text-ink-soft" title={row.question}>
                    {row.question}
                  </p>
                  {row.criteria.length || row.checks.length ? (
                    <p className="mt-0.5 text-[11px] text-ink-mute">
                      {[
                        row.criteria.length ? `${row.criteria.length} criteria` : null,
                        row.checks.length ? `${row.checks.length} checks` : null,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  ) : null}
                </td>
                <td className="px-3 py-2 align-top text-[12px] text-ink-soft">
                  <span className="line-clamp-2">{row.candidateId}</span>
                </td>
                <td className="px-3 py-2 align-top text-right">
                  <span className="tnum text-[12.5px] font-medium">
                    {formatMarks(row.authorMarks)}
                  </span>
                  <span className="tnum text-[11.5px] text-ink-mute">
                    /{formatMarks(row.maxMarks)}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
