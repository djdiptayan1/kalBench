"use client";

import {
  useEffect,
  useId,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type ReactNode,
} from "react";
import { CheckIcon, CopyIcon, XIcon } from "./icons";

export function cn(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(" ");
}

/* -------------------------------------------------------------------------- */
/* Buttons                                                                    */
/* -------------------------------------------------------------------------- */

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "ghost" | "danger";
  size?: "sm" | "md";
  busy?: boolean;
};

const BUTTON_BASE =
  "inline-flex items-center justify-center gap-1.5 rounded-[9px] font-medium whitespace-nowrap transition-[background-color,border-color,color,transform,box-shadow] duration-150 ease-snap active:scale-[0.985] disabled:pointer-events-none disabled:opacity-45";
const BUTTON_SIZES = {
  sm: "h-8 px-3 text-[12.5px]",
  md: "h-9 px-3.5 text-[13px]",
};
const BUTTON_VARIANTS = {
  primary: "bg-harbor text-white shadow-[0_1px_1px_rgb(23_33_40/0.12)] hover:bg-harbor-deep",
  secondary: "border border-line-strong bg-white text-ink hover:border-ink-mute hover:bg-panel",
  ghost: "text-ink-soft hover:bg-panel hover:text-ink",
  danger: "border border-off/25 bg-off-soft text-off hover:bg-off-soft/70",
};

export function buttonClass(
  variant: keyof typeof BUTTON_VARIANTS = "secondary",
  size: keyof typeof BUTTON_SIZES = "md",
  className?: string,
): string {
  return cn(BUTTON_BASE, BUTTON_SIZES[size], BUTTON_VARIANTS[variant], className);
}

export function Button({
  variant = "secondary",
  size = "md",
  busy,
  className,
  children,
  disabled,
  ...props
}: ButtonProps) {
  return (
    <button
      className={buttonClass(variant, size, className)}
      disabled={disabled || busy}
      {...props}
    >
      {busy ? <Spinner /> : null}
      {children}
    </button>
  );
}

export function IconButton({
  label,
  children,
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={cn(
        "inline-grid h-8 w-8 place-items-center rounded-[8px] text-ink-mute transition-[background-color,color,transform] duration-150 ease-snap hover:bg-panel hover:text-ink active:scale-[0.96] disabled:opacity-40",
        className,
      )}
      {...props}
    >
      {children}
    </button>
  );
}

/* -------------------------------------------------------------------------- */
/* Small display pieces                                                       */
/* -------------------------------------------------------------------------- */

export function Spinner({ className }: { className?: string }) {
  return (
    <svg
      className={cn("h-3.5 w-3.5 animate-spin", className)}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden
    >
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.22" strokeWidth="2.6" />
      <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
    </svg>
  );
}

type Tone = "neutral" | "harbor" | "match" | "near" | "off";

const CHIP_TONES: Record<Tone, string> = {
  neutral: "border-line bg-panel text-ink-soft",
  harbor: "border-harbor/20 bg-harbor-soft text-harbor-deep",
  match: "border-match/20 bg-match-soft text-match",
  near: "border-near/25 bg-near-soft text-near",
  off: "border-off/20 bg-off-soft text-off",
};

export function Chip({
  children,
  tone = "neutral",
  className,
}: {
  children: ReactNode;
  tone?: Tone;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-[6px] border px-1.5 py-0.5 text-[11.5px] font-medium leading-4",
        CHIP_TONES[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

/** A label for a group of controls, not a decorative eyebrow. */
export function FieldLabel({ children, htmlFor }: { children: ReactNode; htmlFor?: string }) {
  return (
    <label htmlFor={htmlFor} className="text-[12px] font-medium text-ink-soft">
      {children}
    </label>
  );
}

export function ProgressBar({
  value,
  max,
  label,
  tone = "harbor",
}: {
  value: number;
  max: number;
  label: string;
  tone?: "harbor" | "match";
}) {
  const pct = max > 0 ? Math.min(100, Math.max(0, (value / max) * 100)) : 0;
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={value}
      aria-valuetext={`${value} of ${max}`}
      className="h-1.5 w-full overflow-hidden rounded-full bg-line"
    >
      <div
        className={cn(
          "h-full rounded-full transition-[width] duration-300 ease-snap",
          tone === "match" ? "bg-match" : "bg-harbor",
        )}
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}

/**
 * A normalised mark bar. The fill is the AI's mark, the tick is the author's.
 * Because width is a share of the question's maximum, a 5-mark video and a
 * 100-mark artifact can sit in the same column.
 */
export function MarkRuler({
  value,
  max,
  author,
  tone = "harbor",
  size = "sm",
  label,
}: {
  value: number | null;
  max: number;
  author?: number | null;
  tone?: "harbor" | "match" | "near" | "off";
  size?: "sm" | "md";
  label?: string;
}) {
  const pct = (n: number) => (max > 0 ? Math.min(100, Math.max(0, (n / max) * 100)) : 0);
  const fill = {
    harbor: "bg-harbor",
    match: "bg-match",
    near: "bg-near",
    off: "bg-off",
  }[tone];
  return (
    <div
      className={cn("relative w-full rounded-full bg-line/80", size === "md" ? "h-1.5" : "h-1")}
      role="img"
      aria-label={
        label ??
        `${value === null ? "not graded" : `${value} of ${max}`}${
          author === null || author === undefined ? "" : `, author ${author}`
        }`
      }
    >
      {value !== null ? (
        <div
          className={cn("absolute inset-y-0 left-0 rounded-full", fill)}
          style={{ width: `${pct(value)}%` }}
        />
      ) : null}
      {author !== null && author !== undefined ? (
        <div
          className={cn(
            "absolute top-1/2 w-[1.5px] -translate-y-1/2 rounded-full bg-ink",
            size === "md" ? "h-3" : "h-2",
          )}
          style={{ left: `calc(${pct(author)}% - 0.75px)` }}
        />
      ) : null}
    </div>
  );
}

export function CopyButton({
  text,
  label = "Copy",
  className,
}: {
  text: string;
  label?: string;
  className?: string;
}) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const id = window.setTimeout(() => setCopied(false), 1400);
    return () => window.clearTimeout(id);
  }, [copied]);
  return (
    <button
      type="button"
      aria-label={copied ? "Copied" : label}
      title={copied ? "Copied" : label}
      onClick={() => {
        void navigator.clipboard.writeText(text).then(() => setCopied(true));
      }}
      className={cn(
        "inline-grid h-7 w-7 place-items-center rounded-[7px] text-ink-mute transition-colors duration-150 hover:bg-panel hover:text-ink",
        className,
      )}
    >
      {copied ? <CheckIcon size={14} className="text-match" /> : <CopyIcon size={14} />}
    </button>
  );
}

/* -------------------------------------------------------------------------- */
/* Dialogs                                                                    */
/* -------------------------------------------------------------------------- */

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])';

export function useDialogFocus(open: boolean, onClose: () => void) {
  const panelRef = useRef<HTMLDivElement>(null);
  const restoreRef = useRef<HTMLElement | null>(null);
  // Keep the latest close handler without re-running the effect on every
  // parent render, which would steal focus back to the panel mid-typing.
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  });

  useEffect(() => {
    if (!open) return;
    restoreRef.current = document.activeElement as HTMLElement | null;
    const panel = panelRef.current;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const visible = () =>
      Array.from(panel?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? []).filter(
        (el) => el.offsetParent !== null || el === document.activeElement,
      );

    const raf = requestAnimationFrame(() => {
      const first = panel?.querySelector<HTMLElement>("[data-autofocus]");
      (first ?? panel)?.focus();
    });

    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        closeRef.current();
        return;
      }
      if (event.key !== "Tab" || !panel) return;
      const items = visible();
      if (!items.length) {
        event.preventDefault();
        panel.focus();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      if (event.shiftKey && (active === first || active === panel)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", onKey);
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = previousOverflow;
      const restore = restoreRef.current;
      if (restore && document.contains(restore)) restore.focus();
    };
  }, [open]);

  return panelRef;
}

/** Keeps a dialog mounted briefly so its exit reads as a transition, not a cut. */
export function usePresence(open: boolean, exitMs = 170) {
  const [mounted, setMounted] = useState(open);
  const [closing, setClosing] = useState(false);

  useEffect(() => {
    if (open) {
      setMounted(true);
      setClosing(false);
      return;
    }
    if (!mounted) return;
    setClosing(true);
    const id = window.setTimeout(() => {
      setMounted(false);
      setClosing(false);
    }, exitMs);
    return () => window.clearTimeout(id);
  }, [open, mounted, exitMs]);

  return { mounted, closing };
}

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  children,
  footer,
  size = "md",
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: ReactNode;
  footer?: ReactNode;
  size?: "sm" | "md" | "lg" | "xl";
}) {
  const titleId = useId();
  const panelRef = useDialogFocus(open, onClose);
  const { mounted, closing } = usePresence(open);

  if (!mounted) return null;

  const widths = {
    sm: "max-w-md",
    md: "max-w-xl",
    lg: "max-w-3xl",
    xl: "max-w-5xl",
  };

  return (
    <div
      className={cn(
        "fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-ink/25 p-4 backdrop-blur-[1.5px] sm:items-center",
        closing ? "animate-fade-out" : "animate-fade",
      )}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      role="presentation"
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={cn(
          "my-auto flex max-h-[88vh] w-full flex-col overflow-hidden rounded-[14px] border border-line bg-bg shadow-[0_28px_80px_-30px_rgb(23_33_40/0.45)] outline-none",
          widths[size],
          closing ? "animate-scale-out" : "animate-scale",
        )}
      >
        <div className="flex items-start gap-3 border-b border-line px-5 py-4">
          <div className="min-w-0">
            <h2 id={titleId} className="text-[16px] font-semibold tracking-[-0.015em]">
              {title}
            </h2>
            {subtitle ? <p className="mt-0.5 text-[12.5px] leading-5 text-ink-soft">{subtitle}</p> : null}
          </div>
          <IconButton label="Close" onClick={onClose} className="-mr-1 ml-auto">
            <XIcon size={16} />
          </IconButton>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-5">{children}</div>
        {footer ? (
          <div className="border-t border-line bg-panel/70 px-5 py-3">{footer}</div>
        ) : null}
      </div>
    </div>
  );
}
