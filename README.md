# ai-bench

Give it a complete dataset of files (images, PDFs, DOCX, text, CSV, JSON …), pick
several AI providers/models, and it sends **the exact same input to every model**
and gives you one clean comparison table — raw responses side by side, with
tokens + latency per cell.

Same dataset, many models, one table.

## How it works

```
browser                          serverless / own server
──────                           ──────────────────────
prepare files (resize, extract)  /api/runs        → store run + files
run loop (concurrency ~4)        /api/generate    → 1 file × 1 model → AI SDK → save cell
table viewer + CSV export        /api/runs/:id    → poll / reload detail
```

- The **browser is the queue** — every cell is a single `/api/generate` request,
  so a long run never blocks a serverless function and refreshing the page keeps
  finished cells.
- Provider traffic goes through the **Vercel AI SDK** unified `generateText`:
  OpenAI, Anthropic, Google native; OpenRouter / Groq / Ollama / any
  OpenAI-compatible endpoint via `baseURL`.
- Files never leave your environment; **API keys live in the browser**
  (localStorage, per session) or as server env fallbacks.

## File handling

| kind | what's sent |
|---|---|
| `image` | data URL file part (auto-resized to ≤2048px / jpeg if large) |
| `pdf` | native `application/pdf` file part (works with OpenAI + Google; Anthropic via SDK conversion) |
| `docx` | text extracted in-browser with mammoth |
| `text`/`csv`/`json`/`md` | inlined into the prompt |

## Quickstart

```bash
yarn install
cp .env.example .env          # set DATABASE_URL (Neon free tier is fine)
yarn db:push                  # create runs/items/cells tables
yarn dev                      # http://localhost:3000
```

Paste at least one provider key in the UI → drop files → pick models → run.
Model IDs are free text (`provider:model`, e.g. `openai:gpt-6-astra`,
`google:gemini-4-argon`, `openrouter:anthropic/claude-sonnet-5.5`) — any model ID
the provider supports works.

## Deploy

**Vercel / Netlify** — set `DATABASE_URL` (e.g. Neon), deploy as a normal Next.js
app. The design keeps every request small (one file per call) so it fits serverless
body-size and duration limits. On Vercel Pro you can raise `maxDuration` in
`src/app/api/generate/route.ts`.

**Your own server** — `yarn build && yarn start` with any `DATABASE_URL` (local
Postgres included). Nothing else to run.

## API (for scripting)

```bash
# list/detail shaped like the UI (run, items w/o data, cells)
curl http://localhost:3000/api/runs/123
# remove a run (cascades items + cells)
curl -X DELETE http://localhost:3000/api/runs/123
```

## Ideas later

- LLM-as-judge scoring column (promptfoo-style assertions)
- Cost estimation from provider pricing tables
- OAuth device-flow login for assistant-style endpoints
- Side-by-side PDF/page render in the modal for visual diffing
