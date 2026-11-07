"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { ACCEPT_TYPES, formatBytes, prepareFile } from "@/lib/files";
import { MODEL_SUGGESTIONS, PROVIDERS, providerOf } from "@/lib/models";
import { loadCustomBaseURL, loadKeys, saveCustomBaseURL, saveKeys } from "@/lib/runner";
import type { PreparedFile } from "@/lib/types";

const KIND_STYLES: Record<string, string> = {
  image: "bg-purple-100 text-purple-700",
  pdf: "bg-red-100 text-red-700",
  docx: "bg-blue-100 text-blue-700",
  text: "bg-emerald-100 text-emerald-700",
};

function addModel(
  setModels: React.Dispatch<React.SetStateAction<string[]>>,
  model: string,
) {
  setModels((cur) => (cur.includes(model) || !model.includes(":") ? cur : [...cur, model]));
}

export function RunEditor() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [prompt, setPrompt] = useState(
    "In 3-5 concise bullets, summarize the key content of this file. If it is tabular data, describe its shape, columns and notable patterns.",
  );
  const [models, setModels] = useState<string[]>([]);
  const [providerSel, setProviderSel] = useState("openai");
  const [modelInput, setModelInput] = useState("");
  const [files, setFiles] = useState<PreparedFile[]>([]);
  const [notes, setNotes] = useState<string[]>([]);
  const [preparing, setPreparing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [keys, setKeys] = useState<Record<string, string>>({});
  const [customBaseURL, setCustomBaseURL] = useState("");
  const [keyInputOn, setKeyInputOn] = useState(false);

  useEffect(() => {
    setKeys(loadKeys());
    setCustomBaseURL(loadCustomBaseURL());
    setName(`bench ${new Date().toISOString().slice(0, 10)}`);
  }, []);

  const selectedProviders = useMemo(
    () => Array.from(new Set(models.map((m) => providerOf(m)))),
    [models],
  );
  const keyFormReady = useMemo(
    () =>
      selectedProviders.every(
        (p) =>
          PROVIDERS.find((x) => x.id === p)?.needsKey !== true ||
          (keys[p] ?? "").length > 0 ||
          p === "custom",
      ),
    [selectedProviders, keys],
  );

  async function onFilesChange(e: React.ChangeEvent<HTMLInputElement>) {
    const chosen = Array.from(e.target.files ?? []);
    if (!chosen.length) return;
    e.target.value = "";
    setPreparing(true);
    const prepared: PreparedFile[] = [];
    const newNotes: string[] = [];
    for (const f of chosen) {
      const r = await prepareFile(f);
      if ("skip" in r) newNotes.push(r.reason);
      else prepared.push(r);
    }
    setFiles((cur) => [...cur, ...prepared]);
    setNotes((cur) => [...cur, ...newNotes]);
    setPreparing(false);
  }

  async function onSubmit() {
    setSubmitting(true);
    try {
      const res = await fetch("/api/runs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim() || "bench",
          prompt: prompt.trim(),
          models,
          items: files,
        }),
      });
      if (!res.ok) {
        setNotes((cur) => [
          `failed to create run: HTTP ${res.status}`,
          ...cur,
        ]);
        return;
      }
      const { runId } = (await res.json()) as { runId: number };
      router.push(`/runs/${runId}?autostart=1`);
    } finally {
      setSubmitting(false);
    }
  }

  const canSubmit = models.length > 0 && files.length > 0 && prompt.trim().length > 4;

  return (
    <div className="rounded-xl border border-neutral-200 bg-white p-5 shadow-sm">
      {/* prompt */}
      <div className="space-y-3">
        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Run name"
            className="w-64 rounded-lg border border-neutral-300 px-3 py-2 text-sm focus:border-neutral-900 focus:outline-none"
          />
          <div className="flex-1 text-xs text-neutral-400">
            Every file in the dataset gets this exact prompt. Use{" "}
            <code className="rounded bg-neutral-100 px-1">{"{{filename}}"}</code>{" "}
            anywhere to inject the file name.
          </div>
        </div>
        <textarea
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          rows={4}
          className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm focus:border-neutral-900 focus:outline-none"
        />
      </div>

      {/* models */}
      <div className="mt-6">
        <div className="mb-2 flex items-center gap-3">
          <span className="text-xs font-semibold uppercase tracking-wide text-neutral-500">
            Models ({models.length})
          </span>
          {MODEL_SUGGESTIONS.map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => addModel(setModels, m)}
              disabled={models.includes(m)}
              className="rounded-full border border-neutral-200 px-2.5 py-0.5 text-[11px] text-neutral-500 hover:border-neutral-400 disabled:opacity-40"
            >
              + {m}
            </button>
          ))}
        </div>
        <div className="flex gap-2">
          <select
            value={providerSel}
            onChange={(e) => setProviderSel(e.target.value)}
            className="rounded-lg border border-neutral-300 px-2 py-2 text-sm"
          >
            {PROVIDERS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
          <input
            value={modelInput}
            onChange={(e) => setModelInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                addModel(setModels, `${providerSel}:${modelInput.trim()}`);
                setModelInput("");
              }
            }}
            placeholder="model id, e.g. gpt-6-astra"
            className="flex-1 rounded-lg border border-neutral-300 px-3 py-2 text-sm focus:border-neutral-900 focus:outline-none"
          />
          <button
            type="button"
            onClick={() => {
              addModel(setModels, `${providerSel}:${modelInput.trim()}`);
              if (modelInput.trim()) {
                setModelInput("");
                setKeyInputOn(true);
              }
            }}
            className="rounded-lg bg-neutral-900 px-3 py-2 text-sm text-white hover:bg-neutral-700"
          >
            Add
          </button>
        </div>
        {models.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {models.map((m) => (
              <span
                key={m}
                className="inline-flex items-center gap-1 rounded-full bg-neutral-100 py-0.5 pl-2.5 pr-1 text-xs font-mono"
              >
                {m}
                <button
                  type="button"
                  onClick={() => setModels((cur) => cur.filter((x) => x !== m))}
                  className="ml-1 text-neutral-400 hover:text-neutral-900"
                >
                  ×
                </button>
              </span>
            ))}
          </div>
        )}

        {models.length > 0 && (
          <div className="mt-3 space-y-2 rounded-lg border border-neutral-100 bg-neutral-50 p-3">
            <div className="text-xs text-neutral-500">
              API keys — pasted per session, kept in this browser only (localStorage),
              sent with each request. Provider env vars (.env) also work as fallback.
            </div>
            <button
              type="button"
              onClick={() => setKeyInputOn((v) => !v)}
              className="text-[11px] underline decoration-dotted text-neutral-500 hover:text-neutral-900"
            >
              {keyInputOn ? "hide" : "show"} key fields {keyFormReady ? "" : "(missing keys ok — errors will be shown per cell)"}
            </button>
            {keyInputOn && (
              <div className="grid gap-2 sm:grid-cols-2">
                {selectedProviders.map((p) => {
                  const meta = PROVIDERS.find((x) => x.id === p);
                  if (!meta) return null;
                  if (!meta.needsKey) return null;
                  return (
                    <label key={p} className="text-xs">
                      <span className="mb-1 block font-medium text-neutral-600">
                        {meta.label} key
                      </span>
                      <input
                        type="password"
                        autoComplete="off"
                        value={keys[p] ?? ""}
                        onChange={(e) => setKeys((k) => ({ ...k, [p]: e.target.value }))}
                        onBlur={() => saveKeys(keys)}
                        placeholder={`${p.toUpperCase()}_API_KEY`}
                        className="w-full rounded-lg border border-neutral-300 px-2.5 py-1.5 font-mono text-xs focus:border-neutral-900 focus:outline-none"
                      />
                    </label>
                  );
                })}
                {selectedProviders.includes("custom") && (
                  <label className="text-xs">
                    <span className="mb-1 block font-medium text-neutral-600">
                      Custom provider base URL
                    </span>
                    <input
                      value={customBaseURL}
                      onChange={(e) => setCustomBaseURL(e.target.value)}
                      onBlur={() => saveCustomBaseURL(customBaseURL)}
                      placeholder="https://your-host/v1"
                      className="w-full rounded-lg border border-neutral-300 px-2.5 py-1.5 font-mono text-xs focus:border-neutral-900 focus:outline-none"
                    />
                  </label>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* files */}
      <div className="mt-6">
        <div className="mb-2 flex items-center gap-2">
          <span className="text-xs font-semibold uppercase tracking-wide text-neutral-500">
            Dataset ({files.length})
          </span>
          <label className="cursor-pointer rounded-lg border border-neutral-300 px-2.5 py-1 text-xs hover:border-neutral-900">
            + Add files
            <input
              type="file"
              multiple
              accept={ACCEPT_TYPES}
              onChange={onFilesChange}
              className="hidden"
            />
          </label>
          {preparing && <span className="text-xs text-neutral-400">preparing…</span>}
        </div>
        {files.length > 0 && (
          <ul className="flex flex-wrap gap-1.5">
            {files.map((f, i) => (
              <li
                key={`${f.filename}-${i}`}
                className="inline-flex items-center gap-1.5 rounded-full border border-neutral-200 py-0.5 pl-1.5 pr-1 text-xs"
              >
                <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${KIND_STYLES[f.kind] ?? "bg-neutral-100"}`}>
                  {f.kind}
                </span>
                <span title={f.note ?? f.filename}>{f.filename}</span>
                <span className="text-neutral-400">{formatBytes(f.size)}</span>
                <button
                  type="button"
                  onClick={() => setFiles((cur) => cur.filter((_, j) => j !== i))}
                  className="text-neutral-400 hover:text-neutral-900"
                >
                  ×
                </button>
              </li>
            ))}
          </ul>
        )}
        {notes.length > 0 && (
          <ul className="mt-2 space-y-0.5">
            {notes.slice(0, 5).map((n, i) => (
              <li key={i} className="text-[11px] text-amber-600">
                • {n}
              </li>
            ))}
            <li>
              <button
                type="button"
                onClick={() => setNotes([])}
                className="text-[10px] text-neutral-400 underline"
              >
                dismiss
              </button>
            </li>
          </ul>
        )}
      </div>

      <div className="mt-6 flex items-center gap-3">
        <button
          type="button"
          onClick={onSubmit}
          disabled={!canSubmit || submitting}
          className="rounded-lg bg-neutral-900 px-4 py-2 text-sm font-medium text-white transition hover:bg-neutral-700 disabled:cursor-not-allowed disabled:bg-neutral-300"
        >
          {submitting ? "Creating…" : `Create run · ${files.length} file${files.length === 1 ? "" : "s"} × ${models.length} model${models.length === 1 ? "" : "s"}`}
        </button>
        <span className="text-xs text-neutral-400">
          runs start automatically; refresh mid-run keeps progress
        </span>
      </div>
    </div>
  );
}
