export type ProviderMeta = {
  id: string;
  label: string;
  needsKey: boolean;
  baseURL?: string;
};

export const PROVIDERS: ProviderMeta[] = [
  { id: "openai", label: "OpenAI", needsKey: true },
  { id: "anthropic", label: "Anthropic", needsKey: true },
  { id: "google", label: "Google", needsKey: true },
  { id: "openrouter", label: "OpenRouter", needsKey: true, baseURL: "https://openrouter.ai/api/v1" },
  { id: "groq", label: "Groq", needsKey: true, baseURL: "https://api.groq.com/openai/v1" },
  { id: "ollama", label: "Ollama (local)", needsKey: false, baseURL: "http://localhost:11434/v1" },
  { id: "custom", label: "Custom (OpenAI-compatible)", needsKey: true },
];

export function providerLabel(id: string): string {
  return PROVIDERS.find((p) => p.id === id)?.label ?? id;
}

export function providerOf(model: string): string {
  return model.slice(0, model.indexOf(":") > -1 ? model.indexOf(":") : undefined);
}

export function modelIdOf(model: string): string {
  const i = model.indexOf(":");
  return i === -1 ? model : model.slice(i + 1);
}

// Server-side env var fallbacks, checked when the browser did not send a key.
export function envKeyCandidates(provider: string): string[] {
  switch (provider) {
    case "openai":
      return ["OPENAI_API_KEY"];
    case "anthropic":
      return ["ANTHROPIC_API_KEY"];
    case "google":
      return ["GOOGLE_GENERATIVE_AI_API_KEY", "GOOGLE_API_KEY"];
    case "openrouter":
      return ["OPENROUTER_API_KEY"];
    case "groq":
      return ["GROQ_API_KEY"];
    default:
      return [];
  }
}

// A few known-good examples (IDs change fast — type any model ID you want).
export const MODEL_SUGGESTIONS: string[] = [
  "openai:gpt-6-astra",
  "google:gemini-4-argon",
  "openrouter:anthropic/claude-sonnet-5.5",
];

export const CONCURRENCY_DEFAULT = 4;
