import { formatCost, formatMs, formatPct, formatTokens, modelKey, providerMeta } from "@/lib/providers";
import type { ModelSummary } from "@/lib/stats";

const metrics: { key: keyof Pick<ModelSummary, "avgLatencyMs" | "p95LatencyMs" | "avgGatewayOverheadMs" | "outputTokensPerSecond" | "inputTokens" | "outputTokens" | "costUsd" | "errorRate">; label: string; format: (n: number | null) => string }[] = [
  { key: "avgLatencyMs", label: "Average request latency", format: formatMs },
  { key: "p95LatencyMs", label: "p95 request latency", format: formatMs },
  { key: "avgGatewayOverheadMs", label: "Reported gateway overhead", format: (n) => n === null ? "Not reported" : `${n.toFixed(1)} ms` },
  { key: "outputTokensPerSecond", label: "Output throughput · tokens/s", format: (n) => n === null ? "—" : n.toFixed(1) },
  { key: "inputTokens", label: "Input tokens", format: formatTokens },
  { key: "outputTokens", label: "Output tokens", format: formatTokens },
  { key: "costUsd", label: "Total cost · USD", format: formatCost },
  { key: "errorRate", label: "Failed requests", format: formatPct },
];

const COLORS = ["bg-harbor", "bg-match", "bg-near", "bg-off", "bg-ink-soft"];
export function Performance({ summaries }: { summaries: ModelSummary[] }) {
  return (
    <section aria-label="Performance comparisons" className="rounded-card border border-line bg-bg">
      <div className="border-b border-line px-3.5 py-3">
        <h2 className="text-[13px] font-semibold">Performance comparisons</h2>
        <p className="mt-1 text-[12px] leading-relaxed text-ink-soft">Request latency includes network time and retries. Output throughput uses successful requests with reported tokens, divided by their full request time—not decoding speed. Gateway overhead is reported by LiteLLM, not inferred from direct-provider differences.</p>
        <p className="mt-1 text-[11px] text-ink-mute">Compare the same model and dataset through each provider. Missing usage or pricing stays unknown; cost can be gateway-reported or estimated from published token prices. Each chart has its own scale.</p>
        <ol aria-label="Model legend" className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-[12px]">
          {summaries.map((item, index) => (
            <li key={modelKey(item.model)} className="flex min-w-0 items-start gap-2">
              <span className={`mt-1 h-2.5 w-2.5 shrink-0 rounded-sm ${COLORS[index % COLORS.length]}`} aria-hidden="true" />
              <span className="break-all"><strong>M{index + 1}</strong> · {providerMeta(item.model.provider).short} · {item.model.label}</span>
            </li>
          ))}
        </ol>
      </div>
      <div className="grid gap-4 p-3.5 lg:grid-cols-2">
        {metrics.map((metric) => {
          const maximum = Math.max(0, ...summaries.map((item) => item[metric.key] ?? 0));
          return (
            <figure key={metric.key} className="min-w-0 rounded-[10px] border border-line p-3">
              <figcaption className="mb-3 text-[12px] font-medium">{metric.label}</figcaption>
              <div className="overflow-x-auto">
                <ol className="flex h-48 items-end gap-3 border-b border-line" style={{ minWidth: summaries.length * 76 }}>
                  {summaries.map((item, index) => {
                    const value = item[metric.key];
                    return (
                      <li key={modelKey(item.model)} className="flex h-full min-w-16 flex-1 flex-col justify-end text-center" aria-label={`${providerMeta(item.model.provider).short} ${item.model.label}: ${metric.format(value)}`}>
                        <span className="tnum mb-2 text-[11px]">{metric.format(value)}</span>
                        <div aria-hidden="true" className={`mx-auto w-full max-w-12 rounded-t-[4px] ${value === null ? "border border-dashed border-line-strong" : COLORS[index % COLORS.length]}`} style={{ height: value === null ? 0 : maximum ? value / maximum * 128 : 0 }} />
                        <span className="mt-2 pb-2 text-[11px] font-medium text-ink-soft">M{index + 1}</span>
                      </li>
                    );
                  })}
                </ol>
              </div>
            </figure>
          );
        })}
      </div>
    </section>
  );
}
