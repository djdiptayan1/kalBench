"use client";

import { useEffect, useState } from "react";
import {
  AlertIcon,
  CheckIcon,
  EyeIcon,
  EyeOffIcon,
} from "@/components/icons";
import { Button, Chip, FieldLabel, IconButton, Modal, Spinner, cn } from "@/components/ui";
import { PROVIDERS } from "@/lib/providers";
import type { ProviderId, ProvidersState } from "@/lib/types";

type TestState = {
  status: "idle" | "loading" | "ok" | "error";
  count?: number;
  error?: string;
};

const INPUT =
  "h-9 w-full rounded-[8px] border border-line-strong bg-bg px-2.5 text-[12.5px] text-ink placeholder:text-ink-mute hover:border-ink-mute";

export function ProvidersModal({
  open,
  providers,
  onClose,
  onSave,
}: {
  open: boolean;
  providers: ProvidersState;
  onClose: () => void;
  onSave: (next: ProvidersState) => void;
}) {
  const [draft, setDraft] = useState<ProvidersState>({});
  const [reveal, setReveal] = useState<Partial<Record<ProviderId, boolean>>>({});
  const [tests, setTests] = useState<Partial<Record<ProviderId, TestState>>>({});

  useEffect(() => {
    if (!open) return;
    const next: ProvidersState = {};
    for (const meta of PROVIDERS) {
      next[meta.id] = {
        apiKey: providers[meta.id]?.apiKey ?? "",
        baseURL: providers[meta.id]?.baseURL ?? meta.baseURL,
      };
    }
    setDraft(next);
    setReveal({});
    setTests({});
    // Seed once per open so typing is never overwritten.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  function update(id: ProviderId, patch: { apiKey?: string; baseURL?: string }) {
    setDraft((prev) => ({
      ...prev,
      [id]: {
        apiKey: patch.apiKey ?? prev[id]?.apiKey ?? "",
        baseURL: patch.baseURL ?? prev[id]?.baseURL ?? "",
      },
    }));
    setTests((prev) => ({ ...prev, [id]: { status: "idle" } }));
  }

  async function test(id: ProviderId) {
    const cfg = draft[id];
    if (!cfg) return;
    setTests((prev) => ({ ...prev, [id]: { status: "loading" } }));
    try {
      const res = await fetch("/api/models", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider: id,
          apiKey: cfg.apiKey.trim(),
          baseURL: cfg.baseURL.trim(),
        }),
      });
      const json = (await res.json()) as { models?: unknown[]; error?: string };
      if (!res.ok) throw new Error(json.error ?? `HTTP ${res.status}`);
      setTests((prev) => ({
        ...prev,
        [id]: { status: "ok", count: Array.isArray(json.models) ? json.models.length : 0 },
      }));
    } catch (err) {
      setTests((prev) => ({
        ...prev,
        [id]: { status: "error", error: err instanceof Error ? err.message : "Test failed" },
      }));
    }
  }

  function save() {
    const next: ProvidersState = {};
    for (const meta of PROVIDERS) {
      const cfg = draft[meta.id];
      const apiKey = cfg?.apiKey.trim() ?? "";
      if (!apiKey) continue;
      next[meta.id] = { apiKey, baseURL: cfg?.baseURL.trim() || meta.baseURL };
    }
    onSave(next);
  }

  const configured = Object.values(draft).filter((cfg) => cfg?.apiKey.trim()).length;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Providers"
      subtitle="One key per provider you want to benchmark. Keys stay in this browser."
      size="lg"
      footer={
        <div className="flex flex-wrap items-center gap-2">
          <p className="max-w-[52ch] text-[11.5px] leading-[1.55] text-ink-mute">
            Saved to this browser&apos;s localStorage. Grading requests pass through this
            app&apos;s own routes and are never stored.
          </p>
          <div className="ml-auto flex shrink-0 gap-1.5">
            <Button variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button variant="primary" onClick={save}>
              Save {configured ? `${configured} key${configured === 1 ? "" : "s"}` : "providers"}
            </Button>
          </div>
        </div>
      }
    >
      <div className="space-y-3">
        {PROVIDERS.map((meta) => {
          const cfg = draft[meta.id] ?? { apiKey: "", baseURL: meta.baseURL };
          const testState = tests[meta.id] ?? { status: "idle" };
          const isSet = Boolean(cfg.apiKey.trim());
          const shown = Boolean(reveal[meta.id]);
          const keyId = `${meta.id}-api-key`;
          const baseId = `${meta.id}-base-url`;

          return (
            <div key={meta.id} className="rounded-[12px] border border-line px-3.5 py-3">
              <div className="flex flex-wrap items-start gap-x-3 gap-y-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[13px] font-medium">{meta.label}</span>
                    {isSet ? (
                      <Chip tone="match">
                        <CheckIcon size={11} />
                        Key set
                      </Chip>
                    ) : (
                      <Chip>No key</Chip>
                    )}
                  </div>
                  <p className="mt-0.5 text-[12px] leading-[1.5] text-ink-soft">{meta.note}</p>
                </div>
                <Button
                  size="sm"
                  className="ml-auto shrink-0"
                  onClick={() => void test(meta.id)}
                  busy={testState.status === "loading"}
                  disabled={(!isSet && meta.id !== "openrouter") || testState.status === "loading"}
                >
                  Test
                </Button>
              </div>

              <div className="mt-2.5 grid gap-2.5 sm:grid-cols-[minmax(0,1fr)_minmax(0,220px)]">
                <div>
                  <FieldLabel htmlFor={keyId}>API key</FieldLabel>
                  <div className="relative mt-1">
                    <input
                      id={keyId}
                      type={shown ? "text" : "password"}
                      value={cfg.apiKey}
                      onChange={(event) => update(meta.id, { apiKey: event.target.value })}
                      placeholder={meta.keyHint}
                      spellCheck={false}
                      autoComplete="off"
                      className={cn(INPUT, "pr-10 font-mono")}
                    />
                    <IconButton
                      label={shown ? `Hide ${meta.label} key` : `Show ${meta.label} key`}
                      aria-pressed={shown}
                      onClick={() =>
                        setReveal((prev) => ({ ...prev, [meta.id]: !prev[meta.id] }))
                      }
                      className="absolute right-1 top-1 h-7 w-7"
                    >
                      {shown ? <EyeOffIcon size={14} /> : <EyeIcon size={14} />}
                    </IconButton>
                  </div>
                </div>
                <div>
                  <FieldLabel htmlFor={baseId}>Base URL</FieldLabel>
                  <input
                    id={baseId}
                    value={cfg.baseURL}
                    onChange={(event) => update(meta.id, { baseURL: event.target.value })}
                    placeholder={meta.baseURL}
                    spellCheck={false}
                    className={cn(INPUT, "mt-1 font-mono text-[11.5px]")}
                  />
                </div>
              </div>

              {testState.status === "ok" ? (
                <p className="mt-2 flex items-center gap-1.5 text-[11.5px] font-medium text-match">
                  <CheckIcon size={13} />
                  Connected — {testState.count} model{testState.count === 1 ? "" : "s"} available.
                </p>
              ) : null}
              {testState.status === "error" ? (
                <p className="mt-2 flex items-start gap-1.5 text-[11.5px] text-off" role="alert">
                  <AlertIcon size={13} className="mt-0.5 shrink-0" />
                  <span>{testState.error}</span>
                </p>
              ) : null}
              {testState.status === "loading" ? (
                <p className="mt-2 flex items-center gap-1.5 text-[11.5px] text-ink-mute">
                  <Spinner />
                  Checking the key…
                </p>
              ) : null}
            </div>
          );
        })}
      </div>
    </Modal>
  );
}
