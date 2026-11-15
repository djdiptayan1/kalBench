import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createOpenAI } from "@ai-sdk/openai";
import { createAnthropic } from "@ai-sdk/anthropic";
import { modelIdOf, providerOf } from "./models";

type ModelOptions = { apiKey?: string; baseURL?: string };

// Builds a unified AI SDK model for "provider:model-id" strings.
// OpenRouter / Groq / Ollama / Custom are OpenAI-compatible, so they ride on
// createOpenAI with a baseURL (documented pattern in the AI SDK provider docs).
export function createModel(model: string, opts: ModelOptions = {}) {
  const provider = providerOf(model);
  const id = modelIdOf(model);
  const apiKey = opts.apiKey || undefined;

  switch (provider) {
    case "openai":
      return createOpenAI({ apiKey })(id);
    case "anthropic":
      return createAnthropic({ apiKey })(id);
    case "google":
      return createGoogleGenerativeAI({ apiKey })(id);
    // OpenAI-compatible endpoints only implement Chat Completions; in AI SDK 7
    // `provider(id)` defaults to the Responses API, so use `.chat(id)` here.
    case "openrouter":
      return createOpenAI({
        apiKey,
        baseURL: "https://openrouter.ai/api/v1",
        headers: { "X-Title": "ai-bench" },
      }).chat(id);
    case "groq":
      return createOpenAI({
        apiKey,
        baseURL: "https://api.groq.com/openai/v1",
      }).chat(id);
    case "ollama":
      return createOpenAI({ baseURL: "http://localhost:11434/v1" }).chat(id);
    case "custom": {
      if (!opts.baseURL) {
        throw new Error(
          "Custom provider needs a base URL (OpenAI-compatible endpoint, e.g. https://host/v1)",
        );
      }
      return createOpenAI({ apiKey, baseURL: opts.baseURL }).chat(id);
    }
    default:
      throw new Error(`Unknown provider: "${provider}"`);
  }
}
