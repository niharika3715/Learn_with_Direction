import { initializeApp, type FirebaseApp } from "firebase/app";
import {
  CustomProvider,
  initializeAppCheck,
  ReCaptchaEnterpriseProvider,
  type AppCheck,
} from "firebase/app-check";

// Always reference `import.meta.env.X` directly. Aliasing `import.meta.env` (e.g. `const env = import.meta.env`)
// makes Vite inline the WHOLE env object into the bundle and defeats dead-code elimination of the DEV branch,
// which leaked VITE_APPCHECK_DEBUG_TOKEN into production builds (see tests/build/bundleHygiene.test.ts).
const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};

/** Env vars required for the AI Logic call path (authDomain/storageBucket are not used by it). */
const REQUIRED: Record<string, string | undefined> = {
  VITE_FIREBASE_API_KEY: firebaseConfig.apiKey,
  VITE_FIREBASE_PROJECT_ID: firebaseConfig.projectId,
  VITE_FIREBASE_APP_ID: firebaseConfig.appId,
  ...(import.meta.env.DEV ? {} : { VITE_RECAPTCHA_ENTERPRISE_SITE_KEY: import.meta.env.VITE_RECAPTCHA_ENTERPRISE_SITE_KEY }),
};

export function missingConfigKeys(): string[] {
  return Object.entries(REQUIRED)
    .filter(([, v]) => !v)
    .map(([k]) => k);
}

let app: FirebaseApp | undefined;
let appCheck: AppCheck | undefined;

/** Idempotent. Throws a readable error if .env.local is incomplete. */
export function initFirebase(): FirebaseApp {
  if (app) return app;

  const missing = missingConfigKeys();
  if (missing.length) {
    throw new Error(
      `Firebase config incomplete. Missing in .env.local: ${missing.join(", ")}. ` +
        `Copy values from Firebase console > Project settings > Your apps (see FIREBASE_SETUP.md).`,
    );
  }

  app = initializeApp(firebaseConfig);

  if (import.meta.env.DEV) {
    // Debug provider (https://firebase.google.com/docs/app-check/web/debug-provider).
    // Must be set before initializeAppCheck. `true` => SDK generates a token, stores it in IndexedDB
    // and logs "Firebase App Check debug token: <uuid>"; a string reuses a registered token.
    self.FIREBASE_APPCHECK_DEBUG_TOKEN = import.meta.env.VITE_APPCHECK_DEBUG_TOKEN || true;
    // `provider` is a required option and has no debug variant. In debug mode the SDK exchanges the
    // debug token and never calls provider.getToken() (verified in @firebase/app-check 0.13.2 source),
    // so a CustomProvider avoids needing a reCAPTCHA site key or loading reCAPTCHA locally.
    appCheck = initializeAppCheck(app, {
      provider: new CustomProvider({
        getToken: () =>
          Promise.reject(new Error("App Check debug mode is not active: FIREBASE_APPCHECK_DEBUG_TOKEN was ignored.")),
      }),
      isTokenAutoRefreshEnabled: true,
    });
  } else {
    appCheck = initializeAppCheck(app, {
      provider: new ReCaptchaEnterpriseProvider(import.meta.env.VITE_RECAPTCHA_ENTERPRISE_SITE_KEY),
      isTokenAutoRefreshEnabled: true,
    });
  }
  return app;
}

/** The App Check instance created by initFirebase() (App Check is initialised right after the app, before any request). */
export function getAppCheckInstance(): AppCheck {
  initFirebase();
  return appCheck!;
}
