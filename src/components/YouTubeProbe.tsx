// ISOLATED DIAGNOSTIC (see services/inference/youtubeProbe.ts). Not part of the learning UI.
import { useState } from "react";
import {
  buildYouTubeProbeRequest,
  describeProbeError,
  runYouTubeProbe,
  YOUTUBE_PROBE_DEFAULT_PROMPT,
  YOUTUBE_PROBE_MIME_TYPE,
  type YouTubeProbeResult,
} from "../services/inference/youtubeProbe";

export function YouTubeProbe() {
  const [url, setUrl] = useState("");
  const [prompt, setPrompt] = useState(YOUTUBE_PROBE_DEFAULT_PROMPT);
  const [mimeType, setMimeType] = useState(YOUTUBE_PROBE_MIME_TYPE);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<YouTubeProbeResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const preview = url.trim() ? buildYouTubeProbeRequest(url.trim(), prompt, mimeType || undefined) : null;

  const run = async () => {
    setBusy(true);
    setResult(null);
    setError(null);
    try {
      setResult(await runYouTubeProbe({ url, prompt, mimeType }));
    } catch (e) {
      setError(describeProbeError(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="space-y-3 rounded border border-amber-300 bg-amber-50 p-4">
      <h2 className="text-lg font-semibold">YouTube probe (cloud only)</h2>
      <p className="text-sm">
        Sends the URL straight to Gemini through Firebase AI Logic as a <code>fileData</code> part. Cloud only: it never uses
        the on-device model. The video is processed in the cloud. Public or unlisted videos only. Nothing is simulated: a
        result below is the real response, and an error is the real API error.
      </p>

      <label className="block text-sm font-medium" htmlFor="probe-url">
        YouTube URL
      </label>
      <input
        id="probe-url"
        className="w-full rounded border p-2"
        placeholder="https://www.youtube.com/watch?v=…"
        value={url}
        onChange={(e) => setUrl(e.target.value)}
      />
      <label className="block text-sm font-medium" htmlFor="probe-mime">
        mimeType (UNVERIFIED; the docs don't say what to use for YouTube)
      </label>
      <input id="probe-mime" className="w-full rounded border p-2" value={mimeType} onChange={(e) => setMimeType(e.target.value)} />
      <label className="block text-sm font-medium" htmlFor="probe-prompt">
        Prompt
      </label>
      <textarea id="probe-prompt" className="w-full rounded border p-2" rows={2} value={prompt} onChange={(e) => setPrompt(e.target.value)} />

      {preview && (
        <details open>
          <summary className="cursor-pointer text-sm font-medium">Request that will be sent to generateContent()</summary>
          <pre className="mt-1 overflow-x-auto whitespace-pre-wrap rounded bg-white p-2 text-xs" data-testid="probe-request">
            {JSON.stringify({ model: preview.model, mode: preview.mode, parts: preview.parts }, null, 2)}
          </pre>
        </details>
      )}

      <button className="rounded bg-black px-3 py-1 text-white disabled:opacity-50" disabled={busy || !url.trim()} onClick={run}>
        {busy ? "Waiting for Gemini…" : "Send to Gemini (cloud)"}
      </button>

      {error && (
        <div role="alert">
          <p className="text-sm font-semibold text-red-800">API error (unmodified):</p>
          <pre className="whitespace-pre-wrap rounded bg-red-50 p-2 text-xs text-red-900" data-testid="probe-error">
            {error}
          </pre>
        </div>
      )}
      {result && (
        <div className="space-y-2" data-testid="probe-result">
          <p className="text-sm">
            inferenceSource reported by the SDK: <strong data-testid="probe-source">{result.inferenceSource ?? "undefined"}</strong> ·{" "}
            {result.latencyMs} ms
          </p>
          <p className="text-sm font-semibold">Response text:</p>
          <pre className="whitespace-pre-wrap rounded bg-white p-2 text-xs">{result.text ?? `(unreadable: ${result.textError})`}</pre>
          <details>
            <summary className="cursor-pointer text-sm font-medium">Raw response fields</summary>
            <pre className="overflow-x-auto whitespace-pre-wrap rounded bg-white p-2 text-xs">{JSON.stringify(result.raw, null, 2)}</pre>
          </details>
        </div>
      )}
    </section>
  );
}
