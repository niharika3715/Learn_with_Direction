# Demo video script (target 2:45, hard limit 3:00)

Legend:
- **[REAL NOW]** can be shown today without a Firebase project, and is genuine (UI states driven by real Chrome and real app code).
- **[NEEDS LIVE]** requires a configured Firebase project and the M1 checks in `docs/m1-verification.md` to pass first. **Do not record these segments until they have actually worked on camera.** Never use scripted/fixture screens, never show a source badge that didn't come from a real response, and say "Cloud" only if the badge says Cloud.

## Before recording
- Firebase configured per FIREBASE_SETUP.md; App Check debug token registered; on-device model **downloaded** (panel shows "On-device model ready"). Do a dry run of the whole flow first.
- Desktop Chrome, window ~1280×800, DevTools closed except for the Network shot (segment 6).
- Pick a public or unlisted video with a clear spoken explanation, ideally under a few minutes for the recording; do a dry run first.
- If Prefer on-device falls back to the cloud during recording, keep it: it demonstrates transparency. Narrate what the badge actually says.

## Script

| Time | Screen | Narration | Status |
|---|---|---|---|
| 0:00–0:15 | Title card, then landing page | "Rereading notes doesn't test understanding. AI tutors do, but they usually send your notes to a server. Learn with Direction lets you choose where the AI runs: on your device or in the cloud." | REAL NOW |
| 0:15–0:40 | Landing: the YouTube link field, mode picker, privacy notice, on-device model panel | "Built on Firebase AI Logic hybrid inference. Prefer on-device is the default, and the app states plainly when text would leave your device. The model panel shows whether Chrome's on-device model is ready." Click through the three radio options and let the privacy sentence change. With a valid link pasted, choose On-device only to show the video block and its explicit switch buttons, then switch to Prefer on-device. (Real UI; no model needed.) | REAL NOW (mode picker and notice are real UI; the model-panel status is whatever Chrome reports, e.g. "not downloaded yet" or "ready") |
| 0:40–1:05 | Paste a public YouTube link, click Analyse video; Overview appears | "Paste a YouTube link. Gemini watches the video once, in the cloud, and writes notes and up to five reasoning questions. The badge says where this ran." Point at the real Prepared badge, the notes, and the line that video analysis always runs in the cloud. | NEEDS LIVE |
| 1:05–1:50 | Start answering; type a short answer (ideally one with a small gap); Submit; spinner; Feedback screen | "Each answer is graded, without re-sending the video, for correctness, completeness and reasoning. It lists the concepts I missed, any misconceptions, what to do next, and a model answer." Highlight the three score bars, missing concepts, model answer. | NEEDS LIVE |
| 1:50–2:10 | Next question; point at the difficulty chip | "The next question adapts to how I'm doing." Only claim it adapted if the chip actually changed on camera. | NEEDS LIVE |
| 2:10–2:30 | Show source badges on feedback; optionally DevTools Network filtered to `firebasevertexai` | "On-device answers never hit Firebase. Cloud answers do. If the app ever switches from on-device to cloud, it tells me why." Show whichever happened for real. To show the contrast, start a new session in Cloud only and show the Network request. | NEEDS LIVE |
| 2:30–2:45 | Finish remaining questions quickly (cut), then Summary | "At the end: overall score, trend, and mastery by concept, so I know what to review." | NEEDS LIVE |
| 2:45–3:00 | Closing card: repo URL, tech list | "Firebase AI Logic hybrid inference, App Check, Chrome's Prompt API with Gemini Nano, and Gemini in the cloud. No custom backend." | REAL NOW |

## Claims to avoid unless measured on camera
- That the notes are accurate to the video: check them against the video before saying so.
- Anything about very long, private, or deleted videos (behaviour not yet observed).
- Any speed, accuracy, or quality claim for Gemini Nano.
- "Your data never leaves your device": true only for On-device only mode with a source badge of On-device. In Prefer on-device it can go to the cloud.
- Anything about offline use unless you actually go offline on camera.
