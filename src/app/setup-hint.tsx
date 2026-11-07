const SETUP_HINT = [
  "Setup: copy .env.example to .env, set DATABASE_URL,",
  "then run: yarn db:push",
  "",
  "Provider API keys are optional server-side — the UI pastes them",
  "per session in the browser.",
].join("\n");

export default function DbHint() {
  return (
    <div className="mx-auto mt-16 max-w-xl rounded-xl border border-neutral-200 bg-white p-6 text-sm shadow-sm">
      <h1 className="mb-2 font-semibold">Database not connected</h1>
      <pre className="whitespace-pre-wrap font-mono text-xs text-neutral-500">
        {SETUP_HINT}
      </pre>
    </div>
  );
}
