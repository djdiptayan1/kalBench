import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createOpenAI } from "@ai-sdk/openai";
import { providerMeta } from "./providers";
import type { ProviderConfig, ProviderId } from "./types";

/**
 * Builds an AI SDK model for a provider. Everything except Gemini speaks the
 * OpenAI chat-completions shape, which is also what KeyProxy exposes.
 */
export function createModel(provider: ProviderId, modelId: string, cfg: ProviderConfig) {
  if (provider === "gemini") {
    const baseURL = cfg.baseURL.trim();
    return createGoogleGenerativeAI({
      apiKey: cfg.apiKey,
      ...(baseURL ? { baseURL } : {}),
    })(modelId);
  }

  const baseURL = cfg.baseURL.trim() || providerMeta(provider).baseURL;

  if (provider === "openrouter") {
    return createOpenAI({
      apiKey: cfg.apiKey,
      baseURL,
      headers: { "X-Title": "kalBench" },
    }).chat(modelId);
  }

  return createOpenAI({ apiKey: cfg.apiKey, baseURL }).chat(modelId);
}
