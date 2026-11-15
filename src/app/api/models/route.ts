import { PROVIDERS, providerMeta } from "@/lib/providers";
import type { ModelInfo, ProviderId } from "@/lib/types";

type ListBody = {
  provider?: unknown;
  apiKey?: unknown;
  baseURL?: unknown;
};

const NON_CHAT = /(embedding|embed-|tts|whisper|transcribe|dall-e|moderation|realtime|audio|image|video|computer-use|codex-mini)/i;

async function getJson(url: string, apiKey: string): Promise<unknown> {
  const res = await fetch(url, {
    headers: apiKey
      ? { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" }
      : { "Content-Type": "application/json" },
    cache: "no-store",
    signal: AbortSignal.timeout(30_000),
  });
  const text = await res.text();
  let json: unknown = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = null;
  }
  if (!res.ok) {
    const message =
      (json as { error?: { message?: string } } | null)?.error?.message ??
      text.slice(0, 240) ??
      res.statusText;
    throw new Error(`${providerMessage(res.status)} ${message}`.trim());
  }
  if (json === null) throw new Error("The endpoint did not return JSON.");
  return json;
}

function providerMessage(status: number): string {
  if (status === 401 || status === 403) return "Key rejected (401/403).";
  if (status === 404) return "Endpoint not found (404).";
  if (status === 429) return "Rate limited (429).";
  if (status >= 500) return `Upstream error (${status}).`;
  return `Request failed (${status}).`;
}

function num(value: unknown): number | null {
  const n = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
  return Number.isFinite(n) ? n : null;
}

function toInfo(
  provider: ProviderId,
  id: string,
  label: string,
  inputPrice: number | null,
  outputPrice: number | null,
  contextWindow: number | null,
): ModelInfo {
  return {
    provider,
    id,
    label: label && label !== id ? `${label}` : id,
    inputPrice,
    outputPrice,
    contextWindow,
  };
}

async function listOpenAI(apiKey: string, baseURL: string): Promise<ModelInfo[]> {
  const json = (await getJson(`${baseURL}/models`, apiKey)) as {
    data?: { id?: string }[];
  };
  const data = Array.isArray(json.data) ? json.data : [];
  return data
    .map((m) => (typeof m.id === "string" ? m.id : null))
    .filter((id): id is string => Boolean(id) && !NON_CHAT.test(id as string))
    .map((id) => toInfo("openai", id, id, null, null, null));
}

async function listGemini(apiKey: string, baseURL: string): Promise<ModelInfo[]> {
  const base = baseURL.replace(/\/+$/, "");
  const json = (await getJson(`${base}/models?key=${encodeURIComponent(apiKey)}&pageSize=1000`, "")) as {
    models?: {
      name?: string;
      displayName?: string;
      inputTokenLimit?: number;
      supportedGenerationMethods?: string[];
    }[];
  };
  const models = Array.isArray(json.models) ? json.models : [];
  return models
    .filter((m) => {
      const methods = m.supportedGenerationMethods ?? [];
      return typeof m.name === "string" && methods.includes("generateContent");
    })
    .map((m) => {
      const id = (m.name ?? "").replace(/^models\//, "");
      return toInfo("gemini", id, m.displayName ?? id, null, null, num(m.inputTokenLimit));
    });
}

async function listOpenRouter(apiKey: string, baseURL: string): Promise<ModelInfo[]> {
  const json = (await getJson(`${baseURL}/models`, apiKey)) as {
    data?: {
      id?: string;
      name?: string;
      context_length?: number;
      pricing?: { prompt?: string; completion?: string };
    }[];
  };
  const data = Array.isArray(json.data) ? json.data : [];
  return data
    .filter((m): m is typeof m & { id: string } => typeof m.id === "string")
    .map((m) => {
      // OpenRouter prices are USD per token.
      const input = num(m.pricing?.prompt);
      const output = num(m.pricing?.completion);
      return toInfo(
        "openrouter",
        m.id,
        m.name ?? m.id,
        input === null ? null : input * 1_000_000,
        output === null ? null : output * 1_000_000,
        num(m.context_length),
      );
    });
}

async function listKeyProxy(apiKey: string, baseURL: string): Promise<ModelInfo[]> {
  const json = (await getJson(`${baseURL}/models`, apiKey)) as {
    data?: {
      id?: string;
      name?: string;
      x_keyproxy?: {
        contextWindow?: number;
        cost?: { input?: number; output?: number };
      };
    }[];
  };
  const data = Array.isArray(json.data) ? json.data : [];
  return data
    .filter((m): m is typeof m & { id: string } => typeof m.id === "string")
    .map((m) => {
      // KeyProxy reports USD per 1M tokens already.
      return toInfo(
        "keyproxy",
        m.id,
        m.name ?? m.id,
        num(m.x_keyproxy?.cost?.input),
        num(m.x_keyproxy?.cost?.output),
        num(m.x_keyproxy?.contextWindow),
      );
    });
}

async function listLiteLLM(apiKey: string, baseURL: string): Promise<ModelInfo[]> {
  const json = (await getJson(`${baseURL}/models`, apiKey)) as { data?: { id?: string }[] };
  const models = [...new Map((Array.isArray(json.data) ? json.data : []).map((m) => [m.id, m])).values()]
    .filter((m): m is { id: string } => typeof m.id === "string" && !NON_CHAT.test(m.id))
    .map((m) => toInfo("litellm", m.id, m.id, null, null, null));
  // Metadata permissions vary by virtual key; model discovery must still work without them.
  const info = await getJson(`${baseURL.replace(/\/v1$/, "")}/model/info`, apiKey).catch(() => null) as {
    data?: { model_name?: string; model_info?: { input_cost_per_token?: number; output_cost_per_token?: number; max_input_tokens?: number } }[];
  } | null;
  for (const model of models) {
    const entries = info?.data?.filter((entry) => entry.model_name === model.id) ?? [];
    const prices = entries.map((entry) => entry.model_info);
    const first = prices[0];
    // A routed alias can have differently priced deployments; do not invent one price.
    if (first && prices.every((p) => p?.input_cost_per_token === first.input_cost_per_token && p?.output_cost_per_token === first.output_cost_per_token)) {
      const input = num(first.input_cost_per_token);
      const output = num(first.output_cost_per_token);
      model.inputPrice = input !== null && input >= 0 ? input * 1_000_000 : null;
      model.outputPrice = output !== null && output >= 0 ? output * 1_000_000 : null;
      model.contextWindow = num(first.max_input_tokens);
    }
  }
  return models;
}

function byLabel(a: ModelInfo, b: ModelInfo): number {
  return a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: "base" });
}

export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as ListBody | null;
  const provider = body?.provider;
  if (typeof provider !== "string" || !PROVIDERS.some((p) => p.id === provider)) {
    return Response.json({ error: "Unknown provider." }, { status: 400 });
  }

  const apiKey = typeof body?.apiKey === "string" ? body.apiKey.trim() : "";
  const baseURL =
    typeof body?.baseURL === "string" && body.baseURL.trim()
      ? body.baseURL.trim().replace(/\/+$/, "")
      : providerMeta(provider as ProviderId).baseURL.replace(/\/+$/, "");

  if (provider === "litellm" && !/^https?:\/\//i.test(baseURL)) {
    return Response.json({ error: "Enter your LiteLLM gateway HTTP(S) base URL under Providers." }, { status: 400 });
  }
  try {
    let models: ModelInfo[] = [];
    switch (provider as ProviderId) {
      case "openai":
        if (!apiKey) throw new Error("An API key is required.");
        models = await listOpenAI(apiKey, baseURL);
        break;
      case "gemini":
        if (!apiKey) throw new Error("An API key is required.");
        models = await listGemini(apiKey, baseURL);
        break;
      case "openrouter":
        models = await listOpenRouter(apiKey, baseURL);
        break;
      case "keyproxy":
        if (!apiKey) throw new Error("An API key is required.");
        models = await listKeyProxy(apiKey, baseURL);
        break;
      case "litellm":
        if (!apiKey) throw new Error("An API key is required.");
        models = await listLiteLLM(apiKey, baseURL);
        break;
      default:
        throw new Error("Unknown provider.");
    }
    models.sort(byLabel);
    return Response.json({ models });
  } catch (err) {
    const message =
      err instanceof Error
        ? err.name === "TimeoutError" || err.name === "AbortError"
          ? "The provider took too long to respond (30s)."
          : err.message
        : "Could not list models.";
    return Response.json({ error: message }, { status: 502 });
  }
}
