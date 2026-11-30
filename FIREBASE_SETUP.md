# Firebase & Chrome Setup

**MANUAL** = you must do it in a browser/console. **AUTOMATED** = already in the repo. Source for steps 1–5: https://firebase.google.com/docs/ai-logic/hybrid/web/get-started and https://firebase.google.com/docs/ai-logic/app-check

## 1. Create a Firebase project — MANUAL
1. https://console.firebase.google.com → create project (new, or "Add Firebase to Google Cloud project"). Google Analytics is not required.
2. Spark (free) plan is enough for the Gemini Developer API; models listed as "billing not required" on https://firebase.google.com/docs/ai-logic/models (`gemini-3.5-flash-lite`, `gemini-4-hydrogen`, `gemini-3.8-flash`). Free-tier rate limits apply: https://firebase.google.com/docs/ai-logic/quotas

## 2. Register a Web app — MANUAL
1. Project overview → **Add app → Web (`</>`)**. Nickname e.g. `learn-with-direction`. Hosting not needed.
2. Copy the config object values into `.env.local` (template: `.env.example`). AUTOMATED: `src/firebase/config.ts` reads them.

## 3. Enable Firebase AI Logic + Gemini cloud inference — MANUAL
1. Console → **AI Services → AI Logic → Get started**.
2. Pick **Gemini Developer API** (recommended, no cost). Vertex/Agent Platform needs billing.
3. The workflow enables `generativelanguage.googleapis.com` and `firebasevertexai.googleapis.com`, and **automatically enforces App Check for AI Logic**. Consequence: requests fail until step 4 is done.
4. If your API key is restricted, `firebasevertexai.googleapis.com` must be on its allowlist (https://firebase.google.com/docs/ai-logic/faq-and-troubleshooting#required-apis).

AUTOMATED: `src/firebase/ai.ts` → `getAI(app, { backend: new GoogleAIBackend() })`. Cloud default model with SDK 13.x: `gemini-3.5-flash-lite` (override via `inCloudParams.model`).

## 4. App Check — MANUAL console + AUTOMATED code
Local development (debug provider):
1. Console → **Security → App Check → APIs** tab → Firebase AI Logic row: confirm **Enforced**.
2. Run `npm run dev`, open http://localhost:5173 with DevTools console open. `config.ts` sets `self.FIREBASE_APPCHECK_DEBUG_TOKEN = true` (dev only) before `initializeAppCheck`.
3. Console prints `AppCheck debug token: "<uuid>"`.
4. Console → **Security → App Check → Apps** tab → your app → ⋮ → **Manage debug tokens** → add the token.
5. Optionally put the token in `VITE_APPCHECK_DEBUG_TOKEN` so it persists across browsers/profiles. Never commit it. Never add `localhost` to reCAPTCHA domains (Firebase warns against it).

Production: see "Production hardening" below.

**RESOLVED (M1):** `AppCheckOptions.provider` is required and typed `CustomProvider | ReCaptchaV3Provider | ReCaptchaEnterpriseProvider` ([reference](https://firebase.google.com/docs/reference/js/app-check.appcheckoptions)); there is no `DebugProvider`. Debug mode is switched on only by `self.FIREBASE_APPCHECK_DEBUG_TOKEN`. In `@firebase/app-check` 0.13.2 source, when debug mode is on `getToken` exchanges the debug token and never calls `provider.getToken()`. So in dev `config.ts` passes a `CustomProvider` stub (no reCAPTCHA site key, no reCAPTCHA script), and only production builds use `ReCaptchaEnterpriseProvider`. This comes from SDK source, not an explicit doc statement; a real run (recorded in `docs/m1-verification.md`) has not yet confirmed it. The console line is `Firebase App Check debug token: <uuid>`. With `true` the token is stored in IndexedDB (stable per browser profile).

## 5. Chrome on-device Prompt API — MANUAL
1. Chrome desktop ≥ 139 (`chrome://settings/help`). Local machine has 157.0.8103.79.
2. Firebase doc says: set `chrome://flags/#prompt-api-for-gemini-nano-multimodal-input` → **Enabled**, then restart Chrome. **UNVERIFIED:** Chrome's page says the Prompt API ships on the web in Chrome 148, so the flag may be unnecessary on 157; try without, enable if `LanguageModel` is undefined or availability is `unavailable`.
3. Hardware/OS (https://developer.chrome.com/docs/ai/get-started): Win 10/11, macOS 13+, Linux, or Chromebook Plus; ≥ 22 GB free on the Chrome profile volume; GPU > 4 GB VRAM **or** CPU with ≥ 16 GB RAM and ≥ 4 cores; unmetered network for the download. Model is deleted if free space drops below 10 GB.
4. In DevTools console: `await LanguageModel.availability()` → `available` | `downloadable` | `downloading` (`unavailable` = unsupported device/options).
5. If `downloadable`, trigger download with a user click: `await LanguageModel.create()` (or the spike's "Initialize on-device model" button). Several minutes. Check size/status at `chrome://on-device-internals`.
6. Origin must be `http://localhost` (secure context) for local work.

## Production hardening — MANUAL (nothing here has been run against a real project)
Sources: https://firebase.google.com/docs/app-check/web/recaptcha-enterprise-provider · https://firebase.google.com/docs/projects/api-keys

**App Check with reCAPTCHA Enterprise**
1. Google Cloud console → **Fraud Defense** (reCAPTCHA Enterprise): enable the API, create a **Web** key (score-based; leave "Use checkbox challenge" unselected) listing every production domain (max 250). **Never add `localhost`** to a key used in production.
2. Firebase console → **Security → App Check → Apps** → register the Web app with **reCAPTCHA Enterprise** and the key. Optional: token TTL (30 min–7 days, default 1 h) and risk threshold (default 0.5).
3. Put the key in `VITE_RECAPTCHA_ENTERPRISE_SITE_KEY` for the production build (it is public by design). Production builds then use `ReCaptchaEnterpriseProvider` (`src/firebase/config.ts`); the debug branch is compiled out (verified: `tests/bundle/bundleHygiene.test.ts`).
4. Confirm **Security → App Check → APIs → Firebase AI Logic** is **Enforced** only after the production app is registered, otherwise real users get 403s.
5. Optional hardening: limited-use tokens (`getAI(app, { backend, useLimitedUseAppCheckTokens: true })`, then enforce replay protection in the same APIs tab). Not enabled in this app.
6. Delete any debug tokens you registered for development once you no longer need them (App Check → Apps → Manage debug tokens).

**API key restrictions** (Google Cloud console → APIs & Services → Credentials)
- The Firebase web API key is an identifier, not a secret, **if** it is restricted to Firebase APIs. Per Firebase docs: its allowlist must include `firebasevertexai.googleapis.com` (Firebase AI Logic) and must **not** include `generativelanguage.googleapis.com` (Gemini Developer API). Firebase AI Logic holds the Gemini key server-side; never put a Gemini API key in this app.
- Also restrict the key by **HTTP referrer** to your production domains (and to `localhost` only on a separate dev key). Test restriction changes with a separate test key before touching the production key, as Firebase advises.

**Hosting (optional; not set up or deployed)**
- `npm run build` produces static files in `dist/`. Any static host works. For Firebase Hosting: `npm i -g firebase-tools`, `firebase login`, `firebase init hosting` (public directory `dist`, single-page app: yes), `firebase deploy --only hosting`. Add the hosting domain to the reCAPTCHA key and, if restricted, the API key referrers. Deploying publishes the app: do it only deliberately.

## YouTube video input
Source: https://firebase.google.com/docs/ai-logic/input-file-requirements
- Supported on the **Gemini Developer API** backend this app uses. Videos must be **public or unlisted**; one YouTube URL per request. No extra console setup beyond AI Logic and App Check (below), and no Cloud Storage.
- Video requests are cloud-only and count against your Gemini Developer API quota (free tier limits apply; video requests are token-heavy). The Gemini API docs describe YouTube URL input as a preview feature whose limits and pricing may change.
- If requests fail with a 403, it may be App Check **or** an inaccessible video: the app's message names both.

## Checklist
- [ ] (Production) reCAPTCHA Enterprise key, App Check app registered, API key restricted, referrers set
- [ ] Project created · [ ] Web app registered, `.env.local` filled · [ ] AI Logic enabled (Gemini Developer API) · [ ] App Check enforced for AI Logic · [ ] Debug token registered · [ ] Chrome ≥139, model `available`
