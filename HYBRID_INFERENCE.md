# Hybrid Inference

Sources: https://firebase.google.com/docs/ai-logic/hybrid/web/get-started · https://firebase.google.com/docs/ai-logic/hybrid/web/configuration-options · SDK typings `@firebase/ai@3.1.0` (shipped in `firebase@13.4.0`).

## How it works
`getGenerativeModel(ai, { mode })` with a `HybridParams` object returns a `GenerativeModel` that routes each request to either Chrome's built-in model (Prompt API / Gemini Nano, local, no network) or a cloud Gemini model through Firebase AI Logic.

| `InferenceMode` | Behaviour |
|---|---|
| `PREFER_ON_DEVICE` | on-device if available, else cloud |
| `ONLY_ON_DEVICE` | on-device or **throws** |
| `PREFER_IN_CLOUD` | cloud if available, else on-device |
| `ONLY_IN_CLOUD` | cloud or **throws** |

SDK runtime values: `InferenceMode.PREFER_ON_DEVICE === "prefer_on_device"` etc.

## On-device requirements
- Chrome desktop ≥ 139, Firebase JS SDK ≥ 12.5.0 (`inferenceSource` also since 12.5.0).
- Hardware/OS/storage: see FIREBASE_SETUP.md §5. Possible flag `chrome://flags/#prompt-api-for-gemini-nano-multimodal-input`.
- `model.initializeDeviceModel(onProgress)` must run after a user gesture and before the first query. `onProgress` gets 0..1.
- Until the download finishes: `PREFER_ON_DEVICE`/`PREFER_IN_CLOUD`/`ONLY_IN_CLOUD` silently use cloud; `ONLY_ON_DEVICE` waits.
- Limits: single-turn text only (no chat), text + PNG/JPEG image, structured output OK, **9,216 token max**, no tools/function calling, no Live API, no server prompt templates; token counting unreliable. On-device calls do not appear in Firebase AI monitoring.
- Features unsupported on-device (chat, other modalities) fall back to cloud under `PREFER_ON_DEVICE`, but throw under `ONLY_ON_DEVICE`.

## Cloud fallback
Default cloud model in SDK 13.x: `gemini-3.5-flash-lite` (changed from earlier default in 13.0.0). Override: `inCloudParams: { model: "gemini-4-hydrogen" }` (names from the models page). Cloud calls require App Check tokens when enforced.

## Reading the source
```ts
const { response } = await model.generateContent(prompt);
response.inferenceSource; // InferenceSource | undefined
```
`InferenceSource.ON_DEVICE === "on_device"`, `InferenceSource.IN_CLOUD === "in_cloud"` (typings; the docs prose says `ON_DEVICE`/`IN_CLOUD`, compare via the exported constant, not a string). Type is optional → can be `undefined`; the spike displays `undefined` rather than guessing.

## Telling real on-device from cloud
`inferenceSource` is SDK-reported. Corroborate independently:
1. DevTools → Network: no request to `firebasevertexai.googleapis.com` for an on-device call; one for a cloud call.
2. Turn network off (offline) → `PREFER_ON_DEVICE` must still answer, and `ONLY_IN_CLOUD` must fail.
3. `chrome://on-device-internals` shows model status/usage.
4. Firebase console AI monitoring shows cloud requests only; on-device never appears.

## Error handling
- SDK errors are `AIError` with `.code` from `AIErrorCode` (`api-not-enabled`, `request-error`, `response-error`, `fetch-error`, `unsupported`, `no-api-key`, …). Helper: `src/utils/errors.ts`.
- `ONLY_*` modes throw when unavailable.
- Cloud HTTP errors (400 invalid API key, 403 App Check/permission, 429 quota): https://firebase.google.com/docs/ai-logic/error-codes
- Read from `@firebase/ai` 3.1.0 source (NOT yet observed live): `ONLY_ON_DEVICE` with the Prompt API unusable throws `AIError` `api-not-enabled` ("Local LanguageModel API not available in this environment.") when availability is `unavailable`, or `unsupported` ("Inference mode is ONLY_ON_DEVICE, but an on-device model is not available."). Note `api-not-enabled` can therefore mean on-device, not only the cloud API.
- From the same source: under `PREFER_ON_DEVICE`, on-device is used only if `LanguageModel.availability()` is `available` and the request is compatible; otherwise cloud. **If the on-device call itself throws, there is no cloud retry** (the error propagates). `PREFER_IN_CLOUD` falls back to on-device only for some cloud errors.

## Minimal verification implementation
Files: `src/firebase/config.ts`, `src/firebase/ai.ts`, `src/services/inference/hybridInference.ts`, `src/components/InferenceSpike.tsx`. Real SDK calls only, no mocks/simulation. Buttons: **Check Prompt API**, **Initialize on-device model**, **Run PREFER_ON_DEVICE**, **Run ONLY_IN_CLOUD**; result shows requested mode, actual `inferenceSource`, latency, text, or the formatted error.

Compile status: `tsc -b`, `vite build`, and the unit test pass. **Inference has not been run.**

## Verification procedure
Prereq: FIREBASE_SETUP.md checklist complete.
1. `npm run dev`, open http://localhost:5173 with DevTools open (console + Network).
2. Register the debug token if first run. Reload.
3. Click **Check Prompt API** → expect `available` or `downloadable`.
4. Click **Initialize on-device model**; wait for 100% (several minutes). Click again/Check → `available`.
5. **Cloud path:** click **Run ONLY_IN_CLOUD**. PASS = text returned, `Actual source: in_cloud`, Network shows a request to `firebasevertexai.googleapis.com`.
6. **On-device path:** click **Run PREFER_ON_DEVICE**. PASS = text returned, `Actual source: on_device`, **no** AI Logic request in Network.
7. **Offline check:** DevTools → Network → Offline. PREFER_ON_DEVICE still answers (`on_device`); ONLY_IN_CLOUD shows an error.
8. **Fallback check:** run PREFER_ON_DEVICE before the model is downloaded (fresh profile or `downloadable` state) → expect `in_cloud`.
9. Record results (browser version, availability value, sources, latencies) in `docs/m1-verification.md`.

## Risks / blockers
| Area | Risk | Action |
|---|---|---|
| Chrome | ≥139 required; local 157 OK. Flag requirement on 157 unverified | Try without flag, then with |
| Hardware | 22 GB free, GPU >4 GB VRAM or CPU 16 GB/4 cores. Local: 16 GB RAM, 8 cores, 99 GB free: should qualify (GPU not checked) | Check `chrome://on-device-internals` |
| Model download | Minutes; needs unmetered network; user gesture; removed if disk <10 GB. **Demo risk** | Pre-download before demo; show progress UI |
| Judges' machines | On-device only on desktop Chrome with hardware above; others get cloud | Demo on our machine; keep cloud fallback working |
| Firebase | Manual project, API enablement, API key allowlist | FIREBASE_SETUP.md |
| App Check | Enforced by default → 403 until debug token registered; reCAPTCHA Enterprise needed for any deployed demo | Register tokens; M6 |
| Cloud | Free-tier rate limits (429); model names/availability change quickly (models page lists `gemini-4-hydrogen`, `gemini-3.8-flash`, `gemini-3.5-flash-lite`) | Pin model via `inCloudParams`; test on demo day |
| SDK | No chat/tools on-device; 9,216 tokens; no on-device monitoring; `inferenceSource` optional | Single-turn prompts, app-owned history, truncate context |
| Docs vs reality | Docs fetched 2026-11-29 and may lag Chrome/SDK | Verify in M1 |
| Hackathon | Rules/judging criteria not given | Provide before M1 |
| Repo | Project dir sits inside a git repo rooted at `/Users/ginjupalli.n` (home), on branch `devin/...` | `git init` here or move before committing; nothing committed |

## M2 service API (`src/services/inference/`)

```ts
generateText(prompt, { mode?, systemPrompt? }): Promise<{ text, source, requestedMode, latencyMs }>
generateJson<T>(prompt, schema, validate, { mode?, systemPrompt? }): Promise<{ data: T, raw, source, requestedMode, latencyMs }>
```
- `source` is always `"on_device" | "in_cloud" | "unknown"` (`unknown` = SDK reported nothing).
- Errors are `InferenceError { kind, retryable, raw?, source?, cause }`. Kinds: `config`, `app-check`, `api-not-enabled`, `prompt-api-unavailable`, `unsupported`, `quota`, `network`, `blocked`, `invalid-json`, `unknown`. Retryable: `quota`, `network`, `invalid-json`. Classification is heuristic on SDK error text/codes.
- Models are cached by `mode + systemPrompt + schema` (JSON key; schema key order matters) because the SDK keeps config per `GenerativeModel` instance.
- Streaming, timeouts, and cancellation are deferred.

### Structured output: which config path
Verified against the typings and the hybrid structured-output doc (https://firebase.google.com/docs/ai-logic/hybrid/web/generate-structured-output):
- Cloud: `inCloudParams.generationConfig = { responseMimeType: "application/json", responseSchema }`.
- On-device: `onDeviceParams.promptOptions.responseConstraint = schema` (same plain object, as in the doc's "plain JSON schema" example, which uses the SDK `SchemaRequest` shape: `type`, `properties`, `required`, `nullable`).
- **`responseJsonSchema` is NOT used.** It exists in the typings (`GenerationConfig.responseJsonSchema`, SDK enforces: mutually exclusive with `responseSchema`, requires `responseMimeType: "application/json"`), but no official doc says it works with the Gemini Developer API or with hybrid mode, and no live request was run. Revisit only after a live test.
- Output is always `JSON.parse`d (a ```json fence is tolerated) and passed through the caller's `validate`; failures throw `invalid-json` with `raw` preserved. The model is never trusted to follow the schema.

### Findings from SDK source that shaped M2 (static reading, not live)
- On-device ignores cloud `systemInstruction`: the adapter sends only `request.contents`. So a system prompt is set on **both** paths (`systemInstruction` and `createOptions.initialPrompts` with role `system`).
- `inCloudParams.model` is required at runtime when `inCloudParams` is given; the SDK's default (`gemini-3.5-flash-lite`) is not exported, so `DEFAULT_CLOUD_MODEL` duplicates it.
- SDK default on-device `expectedInputs` is text **and image**. M2 overrides to text-only (en) so availability does not depend on image/multimodal support. Our `promptApiAvailability()` uses the same options. Whether this changes availability on a real machine is unverified.
- Mutating note: the SDK fills defaults into the `onDeviceParams` object it receives; we build a fresh object per model.

### Explicit unsupported/fallback behaviour
| Situation | Behaviour |
|---|---|
| `PREFER_ON_DEVICE`, model not `available` | cloud, `source: in_cloud` |
| `PREFER_ON_DEVICE`, on-device call throws | error, no retry on cloud |
| `ONLY_ON_DEVICE`, model unusable | `InferenceError` `prompt-api-unavailable` |
| `ONLY_IN_CLOUD`, offline | `InferenceError` `network` |
| on-device JSON invalid | `invalid-json` (retryable) |

### M2 runtime verification still required (none done)
Unit tests use mocked `getGenerativeModel`/model; they prove our parameter building, caching, error mapping, and parsing, **not** live SDK or model behaviour. Pending live checks (after M1 setup):
1. `generateText` returns `source` matching reality (M1 procedure).
2. `generateJson` on cloud: valid JSON for the schema, `source: in_cloud`.
3. `generateJson` on-device: Chrome honours `responseConstraint` built from the `SchemaRequest`-shaped schema (including `nullable`); `source: on_device`. If Chrome rejects the shape, convert to standard JSON Schema for on-device.
4. `systemPrompt` is respected on both paths.
5. Text-only `expectedInputs` makes the SDK use on-device (`LanguageModel.availability` with those options is `available`).
6. Real `ONLY_ON_DEVICE` error text matches the mapping above.

## M5: limits and fallbacks
Static findings from `@firebase/ai` 3.1.0 source and Chrome's Prompt API docs (none observed live):
- The on-device adapter creates a **new Chrome session per request** (single-turn) and does not catch Chrome's exceptions. Chrome's `prompt()` throws `QuotaExceededError` (`requested`, `contextWindow`) when the input cannot fit, so under `PREFER_ON_DEVICE` the SDK would surface an error instead of using the cloud. Our service retries once on the cloud in that case (`cloudFallback`, default on) and reports `fallback.reason`.
- `initialPrompts` (our system prompt) counts toward the context window and is never evicted (Chrome docs), so it is included in the size estimate.
- Chrome exposes `session.contextWindow`/`contextUsage`/`measureContextUsage()`, which could replace the chars/3 estimate with real counts. Not used: it needs a live model, and the SDK creates and destroys sessions internally.
- Observed in real Chrome 157 (no inference run): `typeof LanguageModel === "function"` without enabling any flag in a fresh headless profile; `availability()` resolved to `downloadable` in about 3 s.

## YouTube URL probe (pre-M7; not yet run against a real video)
- Firebase docs: Gemini Developer API accepts a YouTube URL (public or unlisted, one per request) but the Web docs show no code; `gemini-3.5-flash-lite` is on the video-capable model list. `FileData` is typed `{ mimeType, fileUri }` and described as a Cloud Storage file; the `mimeType` to use for YouTube is undocumented (probe default: `video/mp4`, unverified).
- Exact request built by the real SDK (captured in `tests/inference/youtubeProbe.wire.test.ts` with only the network stubbed): `POST https://firebasevertexai.googleapis.com/v1beta/projects/{projectId}/models/gemini-3.5-flash-lite:generateContent`, body `{"generationConfig":{},"safetySettings":[],"contents":[{"role":"user","parts":[{"fileData":{"mimeType":"video/mp4","fileUri":"<youtube url>"}},{"text":"<prompt>"}]}]}`. That the API accepts it is unverified.
- SDK behaviour that forces cloud-only: with the browser build and a ready on-device model, `PREFER_ON_DEVICE` sends a `fileData` part to the on-device path and fails with `request-error` instead of falling back to the cloud (demonstrated in the same test file against a stand-in `LanguageModel`; real Chrome not observed). So video requests must use `ONLY_IN_CLOUD`; the probe hard-codes it.
- Vitest resolves the SDK's Node build, which has no on-device support; tests that need the browser build swap it in explicitly and prove it with control assertions.

## M7: YouTube lessons (code complete; not yet verified end to end)
- **Request:** one `generateContent([fileDataPart, prompt])` on a `ONLY_IN_CLOUD` model with `generationConfig` `responseMimeType: application/json` + `responseSchema` (the video schema). Part: `{ type: "fileData", fileData: { mimeType: "video/mp4", fileUri: "https://www.youtube.com/watch?v=<id>" } }`, identical to the dev-only probe's (a test asserts they match). The URL is rebuilt from the 11-character video id by `src/utils/youtube.ts`, so no other parameters or hosts are ever sent.
- **Mode handling (`src/services/inference/hybridInference.ts`, `video.ts`):** `ONLY_ON_DEVICE` throws `video-requires-cloud` before any SDK call; `PREFER_ON_DEVICE` and `ONLY_IN_CLOUD` are served by the cloud model, with no on-device attempt, no size guard and no fallback logic; `requestedMode` on the result stays the learner's choice. A guard in `run()` throws if a video part would reach a non-cloud model.
- **Source:** whatever the SDK reports (`in_cloud` expected, never assumed; `undefined` becomes "unknown").
- **One analysis per session (Option A):** the video request returns title, concepts (with explanations), important details and questions. `src/learning/notes.ts` builds the grounding text from them in code; every grading request is text-only (`media` is never set) and can use the hybrid path.
- **Errors (heuristic until real failures are observed):** on video requests an HTTP 400/404 becomes `video-unavailable` (non-retryable; the SDK reports these as generic fetch errors, which otherwise classify as retryable "network"); a 403 stays an App Check kind but its hint names both App Check and an inaccessible video; quota, config, network and safety kinds are unchanged. The API's own message is always shown.
- **Docs facts used:** YouTube URL input is supported on the Gemini Developer API for public or unlisted videos, one URL per request (input-file-requirements); `gemini-3.5-flash-lite` is on the video-capable model list (analyze-video). No duration/size limits are documented for URL input. Combining video input with structured output on this model is exercised only by the probe-verified request shape plus tests; the structured-output response for a real video has not been observed.
