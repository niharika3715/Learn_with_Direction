# M1 Verification: Real Hybrid Inference

**Status: NOT COMPLETE.** No real request has been run yet. Nothing below the checklist is filled in.

## Done without a Firebase project (static verification)
- `tsc -b`, `vite build`, `vitest run` (35 tests, mocked SDK) pass.
- Typings (`@firebase/ai` 3.1.0, `@firebase/app-check` 0.13.2) confirm: `getGenerativeModel(ai, HybridParams)`, `InferenceMode.{PREFER_ON_DEVICE,ONLY_ON_DEVICE,PREFER_IN_CLOUD,ONLY_IN_CLOUD}`, `GenerativeModel.initializeDeviceModel(cb?)`, `EnhancedGenerateContentResponse.inferenceSource?: InferenceSource` (`"on_device" | "in_cloud"`), `AIError`/`AIErrorCode`, `AppCheckOptions.provider`.

## Environment (fill in)
- Chrome version:
- OS / RAM / GPU:
- `LanguageModel.availability()` before / after init:
- Debug token registered (yes/no; do not paste the token):

## Results (fill in)
| # | Test | Expected | Actual source | Network evidence | Latency | Pass |
|---|---|---|---|---|---|---|
| 1 | ONLY_IN_CLOUD | `in_cloud`, request to firebasevertexai.googleapis.com | | | | |
| 2 | PREFER_ON_DEVICE, model `available` | `on_device`, no AI Logic request | | | | |
| 3 | Offline: PREFER_ON_DEVICE | `on_device` | | | | |
| 4 | Offline: ONLY_IN_CLOUD | error | | | | |
| 5 | PREFER_ON_DEVICE, model not downloaded | `in_cloud` (fallback) | | | | |

Response text samples:

## M2 live checks (use the spike's JSON buttons; not yet run)
| # | Test | Expected | Actual | Pass |
|---|---|---|---|---|
| 6 | JSON ONLY_IN_CLOUD | valid parsed JSON, `in_cloud` | | |
| 7 | JSON PREFER_ON_DEVICE (model available) | valid parsed JSON, `on_device` | | |
| 8 | systemPrompt on both paths | respected | | |

## Observations without a Firebase project (not inference)
Real headless Chrome 157.0.8103.79 on this Mac, fresh profile, 2026-11-29:
- `typeof LanguageModel` was `function` with no flag changed.
- `LanguageModel.availability()` (with and without text-only `expectedInputs`) resolved to `downloadable` after about 3 s (page load included). The model was never downloaded and no prompt was run.

## YouTube probe (isolated; `/?spike`, section "YouTube probe"; not yet run)
Purpose: find out whether Gemini accepts a YouTube URL as a `fileData` part through Firebase AI Logic. Cloud only, never on-device. Run with a real **public or unlisted** video. Record exactly what the page shows (the raw response or the unmodified API error).

| # | Test | Expected | Actual (paste raw error/response) | Pass |
|---|---|---|---|---|
| Y1 | `https://www.youtube.com/watch?v=<id>`, mimeType `video/mp4` | text that clearly reflects the video's spoken and visual content | | |
| Y2 | Same video, `https://youtu.be/<id>` | accepted, or note the error | | |
| Y3 | If Y1 fails on mimeType: retry with other values (e.g. `video/*`, empty) | note which, if any, works | | |
| Y4 | A private or deleted video | note the exact error text and HTTP status | | |
| Y5 | Check DevTools → Network: request goes to `firebasevertexai.googleapis.com`, `inferenceSource` shown is what the SDK reported | | | |

To judge Y1 properly, pick a video whose answer can't be guessed from the title, and check the summary mentions something only the audio or only the visuals reveal.

## M7 YouTube lesson, end to end (use the main app, not the probe; not yet run)
Use a public or unlisted video with a clear spoken explanation and some on-screen content.

| # | Test | Expected | Actual | Pass |
|---|---|---|---|---|
| V1 | Paste the video link, mode *Prefer on-device*, click *Analyse video* | Overview with "Prepared: Cloud", a title, concepts with explanations, important details, ≤5 questions; all clearly from the video (check at least one fact only the audio or only the visuals gives) | | |
| V2 | DevTools → Network during V1 | One request to `firebasevertexai.googleapis.com` whose body contains the `fileData` URL; none to YouTube from the app | | |
| V3 | Answer questions with the on-device model ready (*Prefer on-device*) | Feedback badges say On-device; Network shows no AI Logic request for grading; **zero** requests contain `fileData` after V1 | | |
| V4 | *Cloud only* session with the same video | Badges say Cloud throughout; still one `fileData` request in total | | |
| V5 | *On-device only* with a valid link | Analyse is disabled with the explanation; no network request; mode unchanged until you click a switch button | | |
| V6 | A private, a deleted, and a non-existent video link | Record each exact error text and HTTP status (they refine the error mapping) | | |
| V7 | A very long video | Record what happens (no limits are assumed in the code) | | |
| V8 | Grading quality: give one clearly wrong and one clearly right answer | Scores and missing concepts match the video's content | | |

## Open questions to record
- Error text from ONLY_ON_DEVICE when unavailable:
- Was the Chrome flag required on this version?
- Any App Check warnings in console?

## Completion criteria
M1 complete only when rows 1 and 2 both pass with real responses and corroborating evidence.
