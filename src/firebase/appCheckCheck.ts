import { getToken } from "firebase/app-check";
import { getAppCheckInstance } from "./config";

export type AppCheckCheckResult =
  | { ok: true; provider: "debug" | "reCAPTCHA Enterprise"; tokenLength: number; expiresAt?: string }
  | { ok: false; provider: "debug" | "reCAPTCHA Enterprise"; error: string };

/** Reads the `exp` claim of the App Check JWT, if it can be decoded. The token itself is never returned. */
function expiryOf(token: string): string | undefined {
  try {
    const payload = JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
    return typeof payload.exp === "number" ? new Date(payload.exp * 1000).toISOString() : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Diagnostic: asks the SDK for an App Check token and reports only whether one was issued, never its value.
 * In development builds the provider is the debug provider (the debug token must be registered in the console);
 * in production builds it is reCAPTCHA Enterprise (the app and key must be registered in the console).
 */
export async function checkAppCheckToken(): Promise<AppCheckCheckResult> {
  const provider = import.meta.env.DEV ? "debug" : "reCAPTCHA Enterprise";
  try {
    const result = (await getToken(getAppCheckInstance(), true)) as { token: string; error?: unknown };
    if (result.error) throw result.error;
    return { ok: true, provider, tokenLength: result.token.length, expiresAt: expiryOf(result.token) };
  } catch (e) {
    return { ok: false, provider, error: e instanceof Error ? `${e.name}: ${e.message}` : String(e) };
  }
}
