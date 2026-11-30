// Diagnostics only (dev-only /?spike page). Shows whether App Check issues a token; never shows the token.
import { useState } from "react";
import { checkAppCheckToken, type AppCheckCheckResult } from "../firebase/appCheckCheck";

export function AppCheckCheck() {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<AppCheckCheckResult | null>(null);

  return (
    <section className="space-y-2 rounded border p-4">
      <h2 className="text-lg font-semibold">App Check token check</h2>
      <p className="text-sm">Requests a fresh App Check token and reports whether one was issued. The token value is not displayed.</p>
      <button
        className="rounded border px-3 py-1 disabled:opacity-50"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setResult(null);
          setResult(await checkAppCheckToken());
          setBusy(false);
        }}
      >
        {busy ? "Requesting…" : "Check App Check token"}
      </button>
      {result?.ok && (
        <p role="status" className="text-sm text-emerald-800" data-testid="appcheck-ok">
          Token issued via {result.provider} (length {result.tokenLength}
          {result.expiresAt ? `, expires ${result.expiresAt}` : ""}).
        </p>
      )}
      {result && !result.ok && (
        <p role="alert" className="whitespace-pre-wrap text-sm text-red-800" data-testid="appcheck-error">
          No token via {result.provider}: {result.error}
        </p>
      )}
    </section>
  );
}
