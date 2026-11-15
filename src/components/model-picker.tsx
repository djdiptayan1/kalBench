"use client";

import { useEffect, useMemo, useState } from "react";
import {
  CheckIcon,
  ChevronRightIcon,
  SearchIcon,
  XIcon,
} from "@/components/icons";
import { Button, Chip, FieldLabel, Modal, Spinner, cn } from "@/components/ui";
import { PROVIDERS, formatPrice, modelKey, providerMeta } from "@/lib/providers";
import type { ModelInfo, ProviderId, ProvidersState } from "@/lib/types";

type ListState = {
  status: "idle" | "unconfigured" | "loading" | "ok" | "error";
  models?: ModelInfo[];
  error?: string;
};

const STATE_TEXT: Record<ListState["status"], string> = {
  idle: "Waiting",
  unconfigured: "No key",
  loading: "Loading",
  ok: "Ready",
  error: "Error",
};

const STATE_DOT: Record<ListState["status"], string> = {
  idle: "bg-line-strong",
  unconfigured: "bg-line-strong",
  loading: "bg-near",
  ok: "bg-match",
  error: "bg-off",
};

export function ModelPicker({
  open,
  providers,
  selected,
  onClose,
  onChange,
  onOpenProviders,
}: {
  open: boolean;
  providers: ProvidersState;
  selected: ModelInfo[];
  onClose: () => void;
  onChange: (models: ModelInfo[]) => void;
  onOpenProviders: () => void;
}) {
  const [active, setActive] = useState<ProviderId>("openai");
  const [lists, setLists] = useState<Partial<Record<ProviderId, ListState>>>({});
  const [query, setQuery] = useState("");
  const [customId, setCustomId] = useState("");

  const usable = (id: ProviderId) => Boolean(providers[id]?.apiKey.trim()) || id === "openrouter";

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setCustomId("");
    setLists({});
    const configured = PROVIDERS.filter((meta) => usable(meta.id));
    setActive(configured[0]?.id ?? "openai");
    for (const meta of PROVIDERS) {
      if (!usable(meta.id)) {
        setLists((prev) => ({ ...prev, [meta.id]: { status: "unconfigured" } }));
        continue;
      }
      void load(meta.id);
    }
    // Only reload when the dialog opens; edits happen through the providers modal.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  async function load(id: ProviderId) {
    const cfg = providers[id];
    if (!cfg?.apiKey.trim() && id !== "openrouter") {
      setLists((prev) => ({ ...prev, [id]: { status: "unconfigured" } }));
      return;
    }
    setLists((prev) => ({ ...prev, [id]: { status: "loading" } }));
    try {
      const res = await fetch("/api/models", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider: id,
          apiKey: cfg?.apiKey ?? "",
          baseURL: cfg?.baseURL ?? "",
        }),
      });
      const json = (await res.json()) as { models?: ModelInfo[]; error?: string };
      if (!res.ok) throw new Error(json.error ?? `HTTP ${res.status}`);
      setLists((prev) => ({ ...prev, [id]: { status: "ok", models: json.models ?? [] } }));
    } catch (err) {
      setLists((prev) => ({
        ...prev,
        [id]: {
          status: "error",
          error: err instanceof Error ? err.message : "Could not load models",
        },
      }));
    }
  }

  const selectedKeys = useMemo(() => new Set(selected.map(modelKey)), [selected]);
  const counts = useMemo(() => {
    const map: Partial<Record<ProviderId, number>> = {};
    for (const model of selected) map[model.provider] = (map[model.provider] ?? 0) + 1;
    return map;
  }, [selected]);

  const activeState = lists[active] ?? { status: "idle" };
  const activeModels = activeState.models ?? [];
  const filtered = query.trim()
    ? activeModels.filter((model) => {
        const needle = query.trim().toLowerCase();
        return model.label.toLowerCase().includes(needle) || model.id.toLowerCase().includes(needle);
      })
    : activeModels;

  function toggle(model: ModelInfo) {
    const key = modelKey(model);
    if (selectedKeys.has(key)) onChange(selected.filter((m) => modelKey(m) !== key));
    else onChange([...selected, model]);
  }

  function move(index: number, delta: number) {
    const next = [...selected];
    const target = index + delta;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]];
    onChange(next);
  }

  function addCustom() {
    const id = customId.trim();
    if (!id) return;
    const model: ModelInfo = {
      provider: active,
      id,
      label: id,
      inputPrice: null,
      outputPrice: null,
      contextWindow: null,
    };
    if (!selectedKeys.has(modelKey(model))) onChange([...selected, model]);
    setCustomId("");
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Select models"
      subtitle="Each selected model grades every case. Their order here is the column order in results."
      size="xl"
      footer={
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[12px] text-ink-soft">
            {selected.length} model{selected.length === 1 ? "" : "s"} selected
          </span>
          {selected.length ? (
            <Button variant="ghost" size="sm" onClick={() => onChange([])}>
              Clear
            </Button>
          ) : null}
          <Button variant="primary" className="ml-auto" onClick={onClose}>
            Done
          </Button>
        </div>
      }
    >
      <div className="flex min-h-[430px] flex-col gap-4 sm:flex-row">
        <div className="shrink-0 sm:w-[180px]">
          <p className="px-2 text-[11.5px] text-ink-mute">Provider</p>
          <div className="mt-1 space-y-0.5">
            {PROVIDERS.map((meta) => {
              const state = lists[meta.id]?.status ?? "idle";
              const count = counts[meta.id] ?? 0;
              return (
                <button
                  key={meta.id}
                  type="button"
                  onClick={() => {
                    setActive(meta.id);
                    setQuery("");
                  }}
                  aria-pressed={active === meta.id}
                  className={cn(
                    "flex w-full items-center gap-2 rounded-[7px] px-2 py-1.5 text-left text-[12px] transition-colors",
                    active === meta.id
                      ? "bg-panel font-medium text-ink"
                      : "text-ink-soft hover:bg-panel/70 hover:text-ink",
                  )}
                >
                  <span
                    className={cn(
                      "h-1.5 w-1.5 shrink-0 rounded-full",
                      STATE_DOT[state],
                      state === "loading" && "animate-pulse",
                    )}
                    aria-hidden
                  />
                  <span className="min-w-0 flex-1 truncate">{meta.short}</span>
                  <span className="shrink-0 text-[10.5px] text-ink-mute">{STATE_TEXT[state]}</span>
                  {count ? (
                    <span className="shrink-0 rounded-[4px] bg-harbor-soft px-1 text-[10.5px] tabular-nums text-harbor-deep">
                      {count}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
          <p className="mt-3 px-2 text-[11px] leading-[1.5] text-ink-mute">
            Keys are managed in{" "}
            <button
              type="button"
              onClick={onOpenProviders}
              className="font-medium text-harbor underline-offset-2 hover:underline"
            >
              Providers
            </button>
            .
          </p>
        </div>

        <div className="min-w-0 flex-1 border-line sm:border-l sm:pl-4">
          {activeState.status === "unconfigured" ? (
            <div className="flex h-full min-h-[280px] flex-col items-center justify-center gap-1.5 px-4 text-center">
              <p className="text-[13px] font-medium">
                {providerMeta(active).label} has no key yet
              </p>
              <p className="max-w-[38ch] text-[12px] leading-[1.6] text-ink-soft">
                Add a key once and every chat model on that provider becomes available here.
              </p>
              <Button size="sm" className="mt-2" onClick={onOpenProviders}>
                Open providers
              </Button>
            </div>
          ) : activeState.status === "error" ? (
            <div className="flex h-full min-h-[280px] flex-col items-center justify-center gap-1.5 px-4 text-center">
              <p className="text-[13px] font-medium text-off">Could not load models</p>
              <p className="max-w-[46ch] text-[12px] leading-[1.6] text-ink-soft">
                {activeState.error}
              </p>
              <Button size="sm" className="mt-2" onClick={() => void load(active)}>
                Retry
              </Button>
            </div>
          ) : activeState.status === "loading" ? (
            <div className="flex h-full min-h-[280px] items-center justify-center gap-2 text-[12px] text-ink-mute">
              <Spinner />
              Loading {providerMeta(active).short} models…
            </div>
          ) : (
            <div className="flex h-full flex-col">
              <div className="relative shrink-0">
                <SearchIcon
                  size={14}
                  className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-mute"
                />
                <input
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  aria-label={`Search ${providerMeta(active).short} models`}
                  placeholder={`Search ${activeModels.length} models…`}
                  className="h-9 w-full rounded-[8px] border border-line-strong bg-bg pl-8 pr-3 text-[12.5px] text-ink placeholder:text-ink-mute"
                />
              </div>

              <div className="mt-2 min-h-0 flex-1 space-y-0.5 overflow-y-auto pr-0.5">
                {filtered.map((model) => {
                  const isSelected = selectedKeys.has(modelKey(model));
                  return (
                    <button
                      key={modelKey(model)}
                      type="button"
                      onClick={() => toggle(model)}
                      aria-pressed={isSelected}
                      className={cn(
                        "flex w-full items-start gap-2.5 rounded-[8px] px-2.5 py-1.5 text-left transition-colors",
                        isSelected ? "bg-harbor-tint" : "hover:bg-panel",
                      )}
                    >
                      <span
                        className={cn(
                          "mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded-[4px] border",
                          isSelected
                            ? "border-harbor bg-harbor text-white"
                            : "border-line-strong bg-bg",
                        )}
                        aria-hidden
                      >
                        {isSelected ? <CheckIcon size={11} /> : null}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[12.5px] font-medium text-ink">
                          {model.label}
                        </span>
                        <span className="block truncate font-mono text-[10.5px] text-ink-mute">
                          {model.id}
                        </span>
                      </span>
                      <span className="shrink-0 text-right text-[10.5px] leading-[1.6] tabular-nums text-ink-mute">
                        {model.inputPrice === null ? (
                          "no price"
                        ) : (
                          <>
                            <span className="block">{formatPrice(model.inputPrice)} in</span>
                            <span className="block">{formatPrice(model.outputPrice)} out</span>
                          </>
                        )}
                      </span>
                    </button>
                  );
                })}
                {!filtered.length ? (
                  <p className="px-2 py-8 text-center text-[12px] text-ink-mute">
                    No models match that search.
                  </p>
                ) : null}
              </div>

              <div className="mt-3 shrink-0 border-t border-line pt-2.5">
                <FieldLabel htmlFor="custom-model-id">
                  Add a model id manually
                </FieldLabel>
                <div className="mt-1 flex gap-1.5">
                  <input
                    id="custom-model-id"
                    value={customId}
                    onChange={(event) => setCustomId(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") addCustom();
                    }}
                    placeholder={`${providerMeta(active).short} model id…`}
                    spellCheck={false}
                    className="h-8 min-w-0 flex-1 rounded-[7px] border border-line bg-panel px-2.5 font-mono text-[11.5px] text-ink placeholder:text-ink-mute"
                  />
                  <Button size="sm" onClick={addCustom} disabled={!customId.trim()}>
                    Add
                  </Button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {selected.length ? (
        <div className="mt-4 border-t border-line pt-3">
          <div className="flex flex-wrap items-baseline gap-2">
            <span className="text-[12px] font-medium">Selected</span>
            <span className="text-[11px] text-ink-mute">
              column order, left to right — use the arrows to reorder
            </span>
          </div>
          <ul className="mt-2 flex flex-wrap gap-1.5">
            {selected.map((model, index) => (
              <li
                key={modelKey(model)}
                className="inline-flex max-w-full items-center gap-1 rounded-[7px] border border-line bg-panel py-1 pl-2 pr-1 text-[11.5px]"
              >
                <span className="tnum text-[10.5px] text-ink-mute">{index + 1}</span>
                <span className="text-[10.5px] text-ink-mute">
                  {providerMeta(model.provider).short}
                </span>
                <span className="max-w-[150px] truncate text-ink" title={model.label}>
                  {model.label}
                </span>
                <button
                  type="button"
                  onClick={() => move(index, -1)}
                  disabled={index === 0}
                  aria-label={`Move ${model.label} earlier`}
                  className="grid h-5 w-5 place-items-center rounded-[4px] text-ink-mute hover:bg-bg hover:text-ink disabled:cursor-not-allowed disabled:opacity-30"
                >
                  <ChevronRightIcon size={12} className="rotate-180" />
                </button>
                <button
                  type="button"
                  onClick={() => move(index, 1)}
                  disabled={index === selected.length - 1}
                  aria-label={`Move ${model.label} later`}
                  className="grid h-5 w-5 place-items-center rounded-[4px] text-ink-mute hover:bg-bg hover:text-ink disabled:cursor-not-allowed disabled:opacity-30"
                >
                  <ChevronRightIcon size={12} />
                </button>
                <button
                  type="button"
                  onClick={() => onChange(selected.filter((m) => modelKey(m) !== modelKey(model)))}
                  aria-label={`Remove ${model.label}`}
                  className="grid h-5 w-5 place-items-center rounded-[4px] text-ink-mute hover:bg-bg hover:text-ink"
                >
                  <XIcon size={12} />
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </Modal>
  );
}
