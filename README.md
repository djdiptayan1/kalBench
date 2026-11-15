# kalBench

Upload a grading dataset once, then watch several AI models grade **the same answers**.
You get the marks they award, their reasons, per-check pass/fail, latency, tokens and
cost — next to your own human marks, so you can see who actually agrees with you.

No database. The dataset and results live in the browser tab; keys live in
`localStorage`. Only the model calls leave your machine.

## Quickstart

```bash
yarn install
yarn dev            # http://localhost:3000
```

1. **Providers** → paste a key for OpenAI, Google Gemini, OpenRouter, KeyProxy or LiteLLM.
   Use **Test** to confirm the key and see how many models it unlocks.
2. **Use sample data** (or drop your own XLSX/CSV) to load question/answer rows.
3. **Select models** → pick any models from the configured providers.
4. **Run** → cells fill in as each grading completes; click a cell to see every
   model's verdict for that case side by side.
5. **Export XLSX** for a `summary` sheet (per-model metrics) and a `results` sheet
   (one row per case × model, with reasons and check details).

`Download template` gives you the exact column layout, prefilled with four example rows.

## Dataset columns

| column | required | meaning |
|---|---|---|
| `case_id` | – | unique id for the row; falls back to `case-N` |
| `question_id` | – | groups rows that belong to the same question |
| `question` | **yes** | the task shown to the grader |
| `max_marks` | – | marks available; defaults to 10 |
| `rubric` | – | one criterion per line, e.g. `Correct result (2)` |
| `checks` | – | one verifiable check per line; the model reports pass/fail for each |
| `reference_answer` | – | gold answer, used privately by the grader |
| `candidate_id` | – | who wrote this answer (student, model, …) |
| `candidate_answer` | **yes** | the answer being graded |
| `author_marks` | – | your human mark — the baseline for agreement metrics |
| `author_reason` | – | your short justification |

CSV and JSON work too. Header aliases are accepted (`answer`, `human_marks`,
`marks`, `prompt`, `criteria`, …), and extra columns are ignored.

## How grading works

Each `/api/grade` call sends the question, max marks, rubric, checks, reference
answer and candidate answer to one model, with a strict grader prompt and
`temperature: 0`. The model must return JSON:

```json
{"marks": 4, "checks": [{"check": "…", "pass": true, "note": "…"}], "reason": "…"}
```

Marks are clamped to `[0, max_marks]`. If a model returns malformed JSON, the
route falls back to extracting a numeric score from the text; if that also fails,
the cell is recorded as an error instead of failing the whole run.

**Metrics**

- **MAE** — mean absolute difference between AI marks and `author_marks`
- **Exact** — share of gradings that exactly match the author
- **Bias** — mean signed difference; positive means the model marks more generously
- **Latency** — measured around the provider call, including SDK retries
- **Cost** — computed from model pricing (KeyProxy and OpenRouter publish it) × tokens

Only rows with `author_marks` enter MAE, bias and exact-match.

## Providers

| provider | endpoint | model list |
|---|---|---|
| OpenAI | `https://api.openai.com/v1` | `/models`, filtered to chat models |
| Gemini | `generativelanguage.googleapis.com/v1beta` | `generateContent` models |
| OpenRouter | `https://openrouter.ai/api/v1` | public `/models`; prices per 1M tokens |
| KeyProxy | `https://keyproxy-hjxpr2mqoa-el.a.run.app/v1` | `/v1/models` incl. `x_keyproxy.cost` |
| LiteLLM | your internal gateway URL (ending in `/v1`) | authorized `/models`; optional `/model/info` pricing |

OpenAI-compatible providers are called through the AI SDK's chat-completions
factory (`.chat(id)`), so Groq-style gateways and KeyProxy work without Responses
API support. Base URLs can be overridden per provider in the Providers dialog.

For LiteLLM, enter your gateway URL and virtual key; no internal address is assumed.
The performance panel compares average/p95 request latency, output tokens/second,
input/output tokens, cost, failure rate and gateway-reported overhead by model/provider.
The panel follows Case by case. Vertical charts share numbered model labels and
a single legend, with horizontal scrolling inside each chart for larger model sets.
Throughput divides output tokens by full successful request duration, not decoding time.
LiteLLM's `x-litellm-overhead-duration-ms` is shown only when reported, and
`x-litellm-response-cost` takes precedence over token-price estimates. Missing headers,
usage or pricing remain unknown. Optional metadata access is not required for model listing.
Compare the same model and dataset across direct and gateway routes; differences alone
do not isolate gateway overhead. These metrics describe this benchmark, not all gateway traffic.
Summary and per-call performance measurements are included in the XLSX export.

## Notes

- Refreshing the page clears the dataset and gradings — export first.
- The app has no storage layer: no Postgres, no Supabase, no files written server-side.
- Deploy anywhere that runs Next.js. Each grading is one small request, so
  serverless function limits are not a problem. `maxDuration` is 120s in
  `src/app/api/grade/route.ts` for slow reasoning models.
