import { useState } from "react";
import { InferenceMode } from "firebase/ai";
import {
  formatInferenceError,
  generateJson,
  generateText,
  initializeDeviceModel,
  promptApiAvailability,
} from "../services/inference/hybridInference";
import { missingConfigKeys } from "../firebase/config";
import { describeAvailability } from "../utils/errors";
import { AppCheckCheck } from "./AppCheckCheck";
import { YouTubeProbe } from "./YouTubeProbe";
import type { InferenceMeta, JsonSchema } from "../types/inference";

// Spike-only schema and validator for the structured-output check.
const DEMO_SCHEMA: JsonSchema = {
  type: "object",
  properties: { answer: { type: "string" }, confidence: { type: "number" } },
  required: ["answer", "confidence"],
};
function validateDemo(v: unknown): { answer: string; confidence: number } {
  const o = v as Record<string, unknown>;
  if (typeof o?.answer !== "string" || typeof o?.confidence !== "number") throw new Error("expected {answer: string, confidence: number}");
  return { answer: o.answer, confidence: o.confidence };
}

type SpikeResult = InferenceMeta & { text: string };

const DEFAULT_PROMPT = "In one sentence, explain why the sky is blue.";

export function InferenceSpike() {
  const [prompt, setPrompt] = useState(DEFAULT_PROMPT);
  const [availability, setAvailability] = useState("unchecked");
  const [progress, setProgress] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<SpikeResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const guarded = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(formatInferenceError(e));
    } finally {
      setBusy(false);
    }
  };

  const run = (mode: InferenceMode) =>
    guarded(async () => {
      setResult(null);
      setResult(await generateText(prompt, { mode, cloudFallback: false }));
    });

  const runJson = (mode: InferenceMode) =>
    guarded(async () => {
      setResult(null);
      const r = await generateJson(prompt, DEMO_SCHEMA, validateDemo, { mode, cloudFallback: false });
      setResult({ ...r, text: `${r.raw}\n\nparsed: ${JSON.stringify(r.data)}` });
    });

  return (
    <main className="mx-auto max-w-2xl space-y-4 p-6 font-sans">
      <h1 className="text-xl font-semibold">Hybrid inference spike</h1>
      <p className="text-sm text-slate-600">Diagnostics: the app's own cloud fallback is disabled here, so results show raw SDK behaviour.</p>
      {missingConfigKeys().length > 0 && (
        <p className="rounded bg-yellow-50 p-2 text-yellow-900">
          Missing in .env.local: {missingConfigKeys().join(", ")}
        </p>
      )}

      <section className="space-x-2">
        <button
          className="rounded border px-3 py-1"
          onClick={() => guarded(async () => setAvailability(describeAvailability(await promptApiAvailability())))}
        >
          Check Prompt API
        </button>
        <span>{availability}</span>
      </section>

      <section className="space-x-2">
        <button
          className="rounded border px-3 py-1"
          disabled={busy}
          onClick={() =>
            guarded(() => initializeDeviceModel((f) => setProgress(Math.round(f * 10000) / 100)))
          }
        >
          Initialize on-device model
        </button>
        {progress !== null && <span>Download: {progress}%</span>}
      </section>

      <textarea
        className="w-full rounded border p-2"
        rows={3}
        value={prompt}
        onChange={(e) => setPrompt(e.target.value)}
      />

      <div className="space-x-2">
        <button
          className="rounded bg-black px-3 py-1 text-white disabled:opacity-50"
          disabled={busy}
          onClick={() => run(InferenceMode.PREFER_ON_DEVICE)}
        >
          Run PREFER_ON_DEVICE
        </button>
        <button
          className="rounded bg-blue-700 px-3 py-1 text-white disabled:opacity-50"
          disabled={busy}
          onClick={() => run(InferenceMode.ONLY_IN_CLOUD)}
        >
          Run ONLY_IN_CLOUD
        </button>
        <button
          className="rounded border px-3 py-1 disabled:opacity-50"
          disabled={busy}
          onClick={() => runJson(InferenceMode.PREFER_ON_DEVICE)}
        >
          JSON PREFER_ON_DEVICE
        </button>
        <button
          className="rounded border px-3 py-1 disabled:opacity-50"
          disabled={busy}
          onClick={() => runJson(InferenceMode.ONLY_IN_CLOUD)}
        >
          JSON ONLY_IN_CLOUD
        </button>
      </div>

      {busy && <p>Running…</p>}
      {error && <pre className="whitespace-pre-wrap rounded bg-red-50 p-2 text-red-800">{error}</pre>}
      {result && (
        <section className="space-y-1 rounded border p-3">
          <p>
            Requested: <code>{result.requestedMode}</code> · Actual source:{" "}
            <strong data-testid="source">{result.source}</strong> · {result.latencyMs} ms
          </p>
          <p className="whitespace-pre-wrap">{result.text}</p>
        </section>
      )}

      <AppCheckCheck />

      <YouTubeProbe />
    </main>
  );
}
