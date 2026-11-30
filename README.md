# Learn with Direction

A study companion built for Google's #BuildHybridAI 2026 hackathon on **Firebase AI Logic hybrid inference**. **Paste a YouTube link** (or, secondarily, text) and get structured notes, up to five reasoning questions, scored feedback on each answer (correctness, completeness, reasoning), missing concepts, misconceptions, a model answer, and a progress summary. The video is analysed once by a Gemini cloud model (video can't run on-device); your answers can then be graded by Chrome's on-device model (Gemini Nano) if you allow it and it is ready, and by the cloud otherwise. You choose which, and the app always shows which one answered.

There is no custom backend: the browser talks to Firebase AI Logic directly.

## Verification status (read this first)

| Area | Status |
|---|---|
| TypeScript, production build, unit and UI tests, real-Chrome responsive layout test | Pass (see [Development](#development)) |
| Production bundle does not contain the App Check debug token | Verified by `tests/bundle/bundleHygiene.test.ts` |
| Chrome 157 exposes `LanguageModel`; `availability()` returned `downloadable` on the dev Mac | Observed once in headless Chrome, no flag set. No model was downloaded and no prompt was run |
| A YouTube URL sent as a `fileData` part through Firebase AI Logic (dev-only probe at `/?spike`) | Reported successful by the project owner; I did not observe it. The SDK's exact wire request is captured in tests |
| **The full YouTube learning flow, structured notes from a real video, answer grading, on-device inference, fallback, and source reporting against real services** | **Not yet verified end to end.** Everything about live behaviour below is "per the Firebase docs and SDK source", not observed. Steps: [docs/m1-verification.md](docs/m1-verification.md) |

Live verification procedure and results table: [docs/m1-verification.md](docs/m1-verification.md) (currently empty of results).

## How it works

1. **Landing:** paste a **YouTube link** (primary; validated as you type) or switch to **Pasted text** (≥100 characters; long text is trimmed to fit the on-device window). Pick an inference mode and see the on-device model status.
2. **Prepare:** one model call returns concepts, explanations, important details and up to 5 questions (understanding, application, reasoning; easy to hard). For a video this is the **only** request that carries the video: Gemini analyses its audio and visuals once, and the result becomes the lesson's notes. Everything after that is text-only.
3. **Answer:** one question at a time. The next question adapts to your recent scores.
4. **Evaluate:** one text-only model call per answer, graded against the notes (for a video, the notes from step 2, never the video again). Scores, missing concepts, misconceptions, actionable steps, and a model answer. Overall score and verdict are computed in code, not by the model.
5. **Summary:** average, level, trend, concept mastery, focus areas. Start a new session any time.

Every result carries a **source badge**: On-device, Cloud, or Unknown, copied from the SDK's `inferenceSource` (never inferred). If the app itself moves a request to the cloud, a note says why.

## Inference modes and privacy

The mode is the learner's explicit choice on the landing screen (default: Prefer on-device) and is shown during the session. The app never changes it on its own.

| Mode (SDK constant) | Behaviour | Your text may go to the cloud? |
|---|---|---|
| Prefer on-device (`PREFER_ON_DEVICE`, default) | On-device when the model is `available` and the request is supported; otherwise the SDK uses the cloud. The app additionally retries once on the cloud if the on-device attempt throws (e.g. the prompt exceeds the context window), the prompt is estimated to be too big, or the on-device JSON is invalid. | **Yes**, whenever one of those happens. The landing screen says so up front and the result says so afterwards |
| On-device only (`ONLY_ON_DEVICE`) | On-device or an error. No cloud path and no fallback | No (per SDK semantics; not yet observed live) |
| Cloud only (`ONLY_IN_CLOUD`) | Always the cloud model through Firebase AI Logic | **Yes**, always |

**YouTube videos are always analysed in the cloud**, in every mode that allows it:

| Mode | Video analysis | Answer grading afterwards |
|---|---|---|
| Prefer on-device | Cloud (disclosed on the landing screen before you start; the SDK is given `ONLY_IN_CLOUD` for this one request, the selected mode is never rewritten) | Your mode: on-device when the model is ready, else cloud |
| On-device only | **Blocked.** The landing screen explains that video needs the cloud, sends nothing, and offers explicit "Switch to Prefer on-device" / "Switch to Cloud only" buttons. The mode only changes if you click one | n/a |
| Cloud only | Cloud | Cloud |

The SDK itself would **not** keep video off the device: with the browser build and a ready on-device model, `PREFER_ON_DEVICE` sends a `fileData` part down the on-device path and fails with `request-error` (shown in `tests/inference/youtubeProbe.wire.test.ts` against a stand-in model). So the app enforces cloud-only in the inference service (and a guard refuses any video part for a non-cloud model).

What is sent to the cloud when it is used: for text, the lesson text (or its trimmed excerpt), the generated concepts/question, and your answer for each step, plus a system prompt; for a video, the YouTube link (Google's Gemini fetches and processes the video; this app downloads nothing and loads no player or thumbnail from YouTube), and later, in modes that use the cloud, the notes and your answers. Nothing is stored by this app (no backend, no persistence); refreshing the page discards the session. Cloud requests are processed by Google under your Firebase project's Gemini API terms: see the Firebase AI Logic docs for retention details. On-device requests are not visible in the Firebase console.

Two fallback layers, kept distinct:
1. **SDK (documented):** `PREFER_ON_DEVICE` silently uses the cloud when the model isn't ready or the input is unsupported. Visible only as `source: Cloud`.
2. **App (`cloudFallback`, default on, `PREFER_ON_DEVICE` only):** the retry described above, reported as "Switched from on-device to the cloud because …". The SDK itself does not catch Chrome's on-device exceptions (read from `@firebase/ai` 3.1.0 source), so without this a too-large prompt would fail instead of falling back.

## Prerequisites

- Node `^22.22.2 || ^24.15.0 || >=26` (Vite 8 alone needs `^20.19 || >=22.12`; jsdom 31 and jest-dom 8 are stricter).
- A Firebase project with Firebase AI Logic (Gemini Developer API) and App Check: [FIREBASE_SETUP.md](FIREBASE_SETUP.md).
- For on-device inference: **desktop** Chrome ≥ 139; Windows 10/11, macOS 13+, Linux, or Chromebook Plus; ≥ 22 GB free disk on the Chrome profile volume; GPU with > 4 GB VRAM or CPU with ≥ 16 GB RAM and ≥ 4 cores; an unmetered connection for the one-time model download. The Firebase doc also lists `chrome://flags/#prompt-api-for-gemini-nano-multimodal-input`; whether it is needed on current Chrome is unconfirmed (one observation above worked without it). Without these, use Cloud only. Sources: [Firebase hybrid docs](https://firebase.google.com/docs/ai-logic/hybrid/web/get-started), [Chrome Prompt API](https://developer.chrome.com/docs/ai/prompt-api).

## Setup

```bash
npm install
cp .env.example .env.local     # fill in values from the Firebase console (see FIREBASE_SETUP.md)
npm run dev                    # http://localhost:5173
```

Without `.env.local` the app still builds and runs; the landing screen warns and generating a lesson shows "Firebase is not configured".

Local development uses the **App Check debug provider** (dev builds only): the console prints `Firebase App Check debug token: <uuid>`; register it under Firebase console → Security → App Check → Apps → Manage debug tokens. Keep it private. Production builds use reCAPTCHA Enterprise instead (`VITE_RECAPTCHA_ENTERPRISE_SITE_KEY`); see [FIREBASE_SETUP.md](FIREBASE_SETUP.md#production-hardening--manual-nothing-here-has-been-run-against-a-real-project) for App Check, API key restrictions and optional hosting. Nothing is deployed from this repository.

## Testing each mode (needs Firebase set up; results not yet recorded)

Open the app, choose a mode on the landing screen, click **Use sample text** then **Start learning**, and check the badge on the Overview ("Prepared: …") and on each Feedback screen ("Evaluated: …").

| To test | Steps | Expected per docs/SDK source (unobserved) |
|---|---|---|
| **YouTube, any cloud-capable mode** | Paste a public or unlisted video link, choose *Prefer on-device* or *Cloud only*, click *Analyse video*. | Overview shows "Prepared: Cloud", the notes and details, and the line "Video analysis always runs in the cloud". Network shows one request carrying the video URL; grading requests contain no video |
| **YouTube blocked** | Choose *On-device only* with a valid link. | Start is disabled with the explanation; nothing is sent; the mode does not change until you click a switch button |
| **Cloud only** | Choose *Cloud only*. | Badge **Cloud**; DevTools → Network shows requests to `firebasevertexai.googleapis.com`. Going offline makes it fail with a "Network problem" error |
| **On-device only** | Make the model ready first: *Download on-device model* until the panel says "On-device model ready", then choose *On-device only*. | Badge **On-device**; no AI Logic requests in Network; keeps working offline. If the model isn't ready you get "On-device model unavailable", never a cloud answer |
| **Prefer on-device** | (a) Model ready: choose *Prefer on-device*. (b) Model not downloaded: same choice. | (a) Badge **On-device**. (b) Badge **Cloud** with no "Switched…" note (SDK-level fallback). The "Switched…" note appears only when the app's own fallback fires, which is hard to trigger on purpose (e.g. an enormous prompt) |

For raw SDK behaviour without the app's fallback, open `/?spike`: it runs plain and JSON requests in Prefer on-device and Cloud only modes with `cloudFallback` disabled, and also shows the Prompt API state.

## Architecture

```
React UI ─► hooks (useLearningFlow, useDeviceModel, useInferenceMode)
              └─► learning engine (pure TS) ─► prompts (pure) 
                     └─ StructuredGenerator ─► services/learningGenerator ─► services/inference ─► firebase/ai
                                                                              ├─ Chrome Prompt API (Gemini Nano)
                                                                              └─ Firebase AI Logic → Gemini (cloud)
```

```
src/
  App.tsx              screens + state wiring; props: engine, deviceModel, configIssues, modeStore
  components/          presentational screens, ModePicker, ModelStatus, ui primitives, InferenceSpike (diagnostics)
  hooks/               useLearningFlow (UI state machine), useDeviceModel, useInferenceMode
  learning/            engine, session/progress, difficulty, scoring, validation, token budget (no Firebase/React)
  prompts/             prompt builders and JSON schemas (no logic)
  services/            inference/ (hybridInference, modelCache, errors, jsonOutput), learningGenerator
  firebase/            config.ts (app + App Check), ai.ts
  types/  utils/       shared types; tokens, errors, uiError, inferenceModeStore, sampleContent, youtube (URL parsing)
tests/                 unit, UI, bundle hygiene, real-Chrome layout
```

Rules: UI → learning → services → firebase; only `src/services` and `src/firebase` import Firebase (a test enforces that `learning`, `prompts` and `types/learning` don't). `src/main.tsx` is the only composition root. See [HYBRID_INFERENCE.md](HYBRID_INFERENCE.md) for SDK findings and the structured-output decision (cloud `responseSchema`, on-device `responseConstraint`; `responseJsonSchema` deliberately unused).

### Learning engine

`createLearningEngine(generate)` takes one dependency, a `StructuredGenerator`. Questions: ≤5, types and difficulties validated, ids assigned in code. Evaluation: scores 0–100 validated strictly (out-of-range rejected, not rescaled); `overall` = 50% correctness + 25% completeness + 25% reasoning, verdict from correctness. Adaptation: ability moving average (start 60); target easy <45, medium, hard ≥75; one level per answer; next question = nearest difficulty, then weakest concepts, then a different type. All model output is validated; malformed or retryable failures are retried once. Material and answers are fenced as data in prompts (reduces, does not eliminate, prompt injection).

### Limits

- **Single-turn only:** every request is one fresh prompt; no history is sent. State lives in the `Session`.
- **9,216-token on-device window** (Firebase docs): prompts plan for 80% minus a reply reserve; lesson text over budget is cut at a paragraph/sentence boundary (shown on the Overview). Tokens are estimated as chars/3, a heuristic.
- Long unbroken text is wrapped (found and fixed by the layout test).

## Development

```bash
npm run typecheck   # tsc -b
npm run build       # tsc -b && vite build
npm test            # vitest: unit, UI (jsdom), bundle hygiene, real-Chrome layout
```

- UI tests run the real engine, prompts and validators and script only the model's reply; none of it is inference.
- `tests/layout/responsive.test.ts` drives every screen at 320/360/390/768/1280px in headless Chrome using a scripted-model fixture page (`tests/layout/fixture.*`, test data only). It is skipped if no Chrome is found (`CHROME_PATH` overrides the lookup).
- `tests/bundle/bundleHygiene.test.ts` builds for production with canary env values and fails if the App Check debug token or the dev-only branch ships.

| Dependency | Version | Note |
|---|---|---|
| react, react-dom | 19.3.1 | |
| typescript | 7.0.2 | |
| vite / @vitejs/plugin-react | 8.3.8 / 6.3.0 | |
| firebase | 13.4.0 | bundles `@firebase/ai` 3.1.0, `@firebase/app-check` 0.13.2; hybrid needs ≥ 12.5.0; default cloud model `gemini-3.5-flash-lite` since 13.0.0 |
| tailwindcss, @tailwindcss/vite | 4.3.5 | |
| vitest, jsdom, Testing Library | 5.1.1, 31.0.1, see `package.json` | |

## Screenshots

`docs/screenshots/landing-desktop.png` and `landing-mobile-390.png` are the real landing screen (the latter at 390px device emulation). Later screens need a live model and are intentionally not shown: we never present scripted fixture data as model output.

## Known limitations

- Live behaviour unverified (see the table at the top); model quality on Gemini Nano is unknown, and small models may grade leniently or fail JSON validation more often.
- Desktop Chrome only for on-device; other browsers use Cloud only.
- YouTube: public or unlisted videos only (per the Firebase docs), one video per lesson. The Firebase pages state no duration or size limits for URL input and none are assumed here; whatever the API rejects is shown as its own message. How private, deleted, restricted or very long videos fail has not been observed, so the error mapping for them is a heuristic. The Gemini API docs call YouTube URL input a preview feature with changing limits and pricing (not confirmed for Firebase AI Logic).
- Grading a video lesson uses the generated notes, not the video: anything the notes miss can't be graded against, and grading quality depends on them. Questions and notes are only as faithful as the model's reading of the video.
- The video analysis is one large cloud request (video tokens are heavy); its one automatic retry on a malformed or rate-limited reply would repeat that cost.
- In-memory session only; English only; answers ≤ 2,000 characters.
- No streaming, cancellation, or request timeouts. An on-device call that hangs is not interrupted.
- Adaptation reorders the questions already generated; it does not write new ones.
- The model-status check waits 10 s, then reports the status as unknown (never "ready").
- No license has been chosen yet (see [docs/DEVPOST.md](docs/DEVPOST.md#submission-checklist)).

## More documentation

[FIREBASE_SETUP.md](FIREBASE_SETUP.md) · [HYBRID_INFERENCE.md](HYBRID_INFERENCE.md) · [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md) · [docs/m1-verification.md](docs/m1-verification.md) · [docs/DEVPOST.md](docs/DEVPOST.md) · [docs/DEMO_SCRIPT.md](docs/DEMO_SCRIPT.md)
