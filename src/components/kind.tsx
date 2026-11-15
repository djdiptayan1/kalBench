import { kindMeta, type KindFamily } from "@/lib/kinds";
import type { QuestionKind } from "@/lib/types";
import { cn } from "./ui";

const FAMILY: Record<KindFamily, { dot: string; tint: string }> = {
  written: { dot: "bg-[oklch(0.55_0.12_290)]", tint: "bg-[oklch(0.975_0.012_290)]" },
  media: { dot: "bg-[oklch(0.58_0.12_20)]", tint: "bg-[oklch(0.975_0.014_20)]" },
  artifact: { dot: "bg-[oklch(0.62_0.11_75)]", tint: "bg-[oklch(0.978_0.018_75)]" },
  code: { dot: "bg-harbor", tint: "bg-harbor-tint" },
  objective: { dot: "bg-[oklch(0.52_0.1_160)]", tint: "bg-[oklch(0.975_0.014_160)]" },
  other: { dot: "bg-ink-mute", tint: "bg-panel" },
};

export function KindChip({
  kind,
  full = false,
  className,
}: {
  kind: QuestionKind;
  full?: boolean;
  className?: string;
}) {
  const meta = kindMeta(kind);
  const family = FAMILY[meta.family];
  return (
    <span
      title={meta.label}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-[6px] px-1.5 py-0.5 text-[10.5px] font-medium tracking-[0.04em] text-ink-soft",
        family.tint,
        className,
      )}
    >
      <span className={cn("h-1.5 w-1.5 shrink-0 rounded-full", family.dot)} aria-hidden />
      <span className="font-mono uppercase leading-4">{meta.short}</span>
      {full ? <span className="font-sans tracking-normal">{meta.label}</span> : null}
    </span>
  );
}

export function familyDot(kind: QuestionKind): string {
  return FAMILY[kindMeta(kind).family].dot;
}
