# Devpost submission draft

> **DRAFT, NOT PUBLISHED.** Do not submit until the live checks in `docs/m1-verification.md` have passed. Sentences marked **[VERIFY]** describe behaviour that has not yet been observed with a real Firebase project; confirm or remove each one. Hackathon rules, judging criteria and required fields were never provided; check them on the Devpost page.

## Title
Learn with Direction

## Tagline
Study notes in, real understanding out, with your choice of where the AI runs: on your device or in the cloud.

## Inspiration / the problem
Rereading notes feels productive but rarely tests understanding. AI tutors can, but most send everything you paste to a server, which is a poor fit for personal notes, coursework, or drafts. On-device models keep text local but are small and not available on every machine. Learners shouldn't have to pick between privacy and a tutor that works everywhere, and they shouldn't have to guess where their text went.

## What it does
Paste a **YouTube link** (or, secondarily, any study text). Learn with Direction:
- has Gemini watch the video once (audio and visuals) and turns it into structured notes: main concepts with explanations and important details; then writes up to five **reasoning** questions (understanding, application, and "why/what-if" reasoning) at mixed difficulty;
- grades each free-text answer, against those notes and without re-sending the video, for **correctness, completeness and reasoning quality**, names the **concepts you missed** and the **misconceptions** it saw, gives actionable next steps, and writes a **model answer**;
- adapts the next question's difficulty to how you're doing, and ends with a **mastery summary** by concept;
- tells you, for every step, whether it ran **On-device**, in the **Cloud**, or **Unknown**, and explains any switch from on-device to cloud.

## How we built it: Firebase AI Logic hybrid inference
- **Firebase JS SDK 13.4** `firebase/ai` with `getGenerativeModel(ai, { mode, inCloudParams, onDeviceParams })`. The learner chooses `PREFER_ON_DEVICE` (default), `ONLY_ON_DEVICE`, or `ONLY_IN_CLOUD`; the app never changes it silently.
- **Video:** the YouTube URL goes straight to Gemini as a `fileData` part (no transcript extraction, no backend). Video can't run on-device, so it is always cloud-only; the app says so before sending, blocks it in On-device only mode until the learner explicitly switches, and never rewrites the chosen mode. **[VERIFY end to end with several real videos.]**
- **On-device:** Chrome's Prompt API (Gemini Nano) through the SDK, used for the text-only answer grading when the learner allows it and the model is ready. **Cloud:** Gemini through Firebase AI Logic, protected by **App Check** (debug provider in development, reCAPTCHA Enterprise in production). No custom backend and no Gemini key in the client.
- **Structured output on both paths:** one schema becomes cloud `responseMimeType` + `responseSchema` and on-device `responseConstraint`; every reply is parsed and validated in code before it is used, and a bad on-device reply is retried on the cloud.
- **Built for the on-device limits:** single-turn prompts only, a 9,216-token budget that sizes lesson text and prompts (and routes oversized prompts to the cloud when the learner allows it), and `inferenceSource` read from every response so the badge is never guessed.
- A pure-TypeScript learning engine (separate from prompts and UI) with strict validation, adaptive difficulty and per-concept mastery; 200+ automated tests, including a real-Chrome responsive test and a production-bundle check that App Check debug tokens never ship.

## Challenges
- The SDK falls back to the cloud before an on-device call starts but does not catch errors thrown *during* one (such as a prompt exceeding Chrome's context window), so we added a transparent, opt-out second fallback layer and kept the two visibly distinct.
- Honest privacy UX: "prefer on-device" can still use the cloud, so the landing screen says exactly when text will leave the device given the live model status, and results say after the fact where they ran.
- A build bug we caught by inspecting the output: aliasing `import.meta.env` inlined every `VITE_*` value, including the App Check debug token, into production bundles. Fixed and covered by a test.

## Accomplishments we're proud of
- A single learning flow that behaves the same on-device and in the cloud, with source and fallback made visible rather than hidden.
- Validation-first handling of small-model output. **[VERIFY: how often Gemini Nano's JSON passes validation in practice.]**

## What we learned
Hybrid inference is less "pick a model" and more "design for two very different models": different limits, different failure modes, and a privacy story the user should be able to see.

## What's next
Persisting sessions locally, streaming responses, request timeouts and cancellation, spaced repetition across sessions, and more languages.

## Impact
Learners turn any public lecture or tutorial video into an active-recall session instead of passively watching it, and can keep their answers on their own device when their hardware allows. **[VERIFY: on-device quality and latency on a supported machine before making any claim about speed, quality, or cost.]** Cloud-only fallback keeps it usable on devices without on-device AI. We make no usage or accuracy claims; none have been measured.

## Built with
React 19, TypeScript, Vite, Tailwind CSS, Firebase AI Logic (Firebase JS SDK 13.4), Firebase App Check, Chrome Prompt API (Gemini Nano), Gemini, Vitest.

## Try it / links
- Repository: **[TODO: public GitHub URL once the repo is set up and a license is added]**
- Demo video: **[TODO: URL after recording; see docs/DEMO_SCRIPT.md]**
- Live app: **[TODO: only if hosting is set up deliberately]**

---

## Submission checklist
Status as of this draft. Nothing has been published, deployed, or pushed.

| Item | Status |
|---|---|
| **Open-source license** | **Missing.** There is no `LICENSE` file and `package.json` has no `license` field. Choose one (an OSI-approved license such as MIT or Apache-2.0 is the usual hackathon requirement; check the rules) and add it. The choice and copyright holder are yours |
| Public repository | **Not set up.** `Learn_with_Direction/` is untracked inside a git repo rooted at `/Users/ginjupalli.n` (home directory) on branch `devin/1767785469-devdeploy-setup`. Do not `git add` from the home directory. Create a separate repo for this folder (`git init` inside it) or copy it out |
| No secrets or `.env` in the repo | Checked: no `.env*` file except `.env.example` (empty values); `.env`, `.env.local`, `*.local`, `dist`, `node_modules` are git-ignored; a scan for API keys, UUID-shaped tokens and private keys found nothing; `package-lock.json` resolves only from `registry.npmjs.org`. Production bundle verified not to contain the debug token. Re-check `git status` before the first commit |
| Firebase web API key | Public by design only if restricted to Firebase APIs (include `firebasevertexai.googleapis.com`, exclude `generativelanguage.googleapis.com`) and by HTTP referrer. Not done yet (FIREBASE_SETUP.md) |
| App Check for production | Code path exists (reCAPTCHA Enterprise); key creation and app registration not done |
| Live verification (M1, M7) | Not done end to end: required before any "it works" claim (docs/m1-verification.md, rows V1-V8) |
| Demo video (<3 min) | Not recorded; script in `docs/DEMO_SCRIPT.md` |
| Devpost fields (rules, category, team, links) | Unknown; rules not provided |
| Screenshots | Real: `docs/screenshots/landing-desktop.png`, `landing-mobile-390.png`. Two obsolete files may still be on disk; they are listed in `.gitignore` so they cannot be committed. Delete them (this environment could not) |
