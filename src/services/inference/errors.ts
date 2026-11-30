import { AIError, AIErrorCode } from "firebase/ai";
import type { InferenceErrorKind, InferenceSourceValue } from "../../types/inference";

const RETRYABLE: ReadonlySet<InferenceErrorKind> = new Set(["quota", "network", "invalid-json"]);

const HINTS: Partial<Record<InferenceErrorKind, string>> = {
  config: "Check .env.local against the Firebase console web app config (FIREBASE_SETUP.md).",
  "app-check":
    "Register the App Check debug token (Console > App Check > Apps > Manage debug tokens) and confirm AI Logic is enforced.",
  "api-not-enabled": "Enable Firebase AI Logic: Console > AI Services > AI Logic > Get started.",
  "prompt-api-unavailable": "Run 'Check Prompt API' and see FIREBASE_SETUP.md section 5. PREFER_ON_DEVICE would fall back to cloud.",
  unsupported: "This request is not supported for the selected inference mode.",
  quota: "Rate limit or quota hit (free tier). Wait and retry.",
  network: "Cloud request failed. Expected for ONLY_IN_CLOUD while offline.",
  blocked: "The response was blocked by safety filters. Rephrase the prompt.",
  "invalid-json": "Model output was not valid for the schema. The raw output is on error.raw.",
  "on-device-error": "The on-device model failed on this request. Cloud fallback is available for PREFER_ON_DEVICE.",
  "video-requires-cloud":
    "Video analysis only runs in the cloud. Switch to Prefer on-device or Cloud only (your text-only answers can still be graded on-device).",
  "video-unavailable":
    "The video must be public or unlisted (Firebase docs). Private, deleted or restricted videos can't be analysed. The message above is the API's own.",
};

/** A 403 on a video request is ambiguous: App Check, or the video itself being inaccessible. */
const VIDEO_403_HINT =
  "A 403 can mean App Check rejected the request (check the debug token / App Check setup) or that the video isn't accessible (it must be public or unlisted).";

export interface InferenceErrorInit {
  cause?: unknown;
  /** Raw model output, set for invalid-json. */
  raw?: string;
  source?: InferenceSourceValue;
  /** "video" when the failed request carried a YouTube video; adjusts classification and hints. */
  context?: "video";
}

export class InferenceError extends Error {
  readonly kind: InferenceErrorKind;
  readonly retryable: boolean;
  readonly raw?: string;
  readonly source?: InferenceSourceValue;
  readonly context?: "video";

  constructor(kind: InferenceErrorKind, message: string, init: InferenceErrorInit = {}) {
    super(message, { cause: init.cause });
    this.name = "InferenceError";
    this.kind = kind;
    this.retryable = RETRYABLE.has(kind);
    this.raw = init.raw;
    this.source = init.source;
    this.context = init.context;
  }

  get hint(): string | undefined {
    if (this.context === "video" && this.kind === "app-check") return VIDEO_403_HINT;
    return HINTS[this.kind];
  }
}

function classify(err: unknown): InferenceErrorKind {
  const message = err instanceof Error ? err.message : String(err);
  const m = message.toLowerCase();
  const code = err instanceof AIError ? err.code : undefined;

  // Messages below come from @firebase/ai 3.1.0 source (ChromeAdapterImpl / callCloudOrDevice).
  if (m.startsWith("firebase config incomplete")) return "config";
  if (
    code === AIErrorCode.NO_API_KEY ||
    code === AIErrorCode.NO_APP_ID ||
    code === AIErrorCode.NO_PROJECT_ID ||
    code === AIErrorCode.NO_MODEL ||
    m.includes("api key not valid")
  )
    return "config";
  // ONLY_ON_DEVICE with the Prompt API unusable surfaces as api-not-enabled ("Local LanguageModel API not available...")
  // or unsupported ("...ONLY_ON_DEVICE, but an on-device model is not available").
  if (m.includes("languagemodel") || m.includes("on-device model is not available")) return "prompt-api-unavailable";
  if (code === AIErrorCode.API_NOT_ENABLED) return "api-not-enabled";
  if (m.includes("app check") || m.includes("appcheck") || m.includes("403") || m.includes("permission_denied"))
    return "app-check";
  if (m.includes("429") || m.includes("quota") || m.includes("resource_exhausted")) return "quota";
  if (code === AIErrorCode.FETCH_ERROR || m.includes("failed to fetch") || m.includes("networkerror")) return "network";
  if (m.includes("blocked")) return "blocked";
  if (code === AIErrorCode.UNSUPPORTED) return "unsupported";
  return "unknown";
}

const VIDEO_WORDS = /video|youtube|private|unavailable|not found|deleted|invalid argument/;
/** Kinds that keep their own meaning on a video request. A 403 stays "app-check" (with a hint naming both causes). */
const KEEP_FOR_VIDEO: ReadonlySet<InferenceErrorKind> = new Set(["config", "api-not-enabled", "quota", "blocked", "app-check"]);

/**
 * Video requests: a rejected video usually surfaces as an HTTP 400/404 from the API, which the SDK reports as a
 * generic fetch error (otherwise classified "network" and retryable). The real error strings for private/deleted
 * videos have not been observed yet, so this is a heuristic; the API's own message is always kept.
 */
function classifyForVideo(err: unknown): InferenceErrorKind {
  const kind = classify(err);
  if (KEEP_FOR_VIDEO.has(kind)) return kind;
  const message = err instanceof Error ? err.message : String(err);
  const status = /\[(\d{3})/.exec(message)?.[1];
  if (status === "400" || status === "404") return "video-unavailable";
  if ((kind === "unknown" || kind === "unsupported") && VIDEO_WORDS.test(message.toLowerCase())) return "video-unavailable";
  return kind;
}

/** Heuristic classification of SDK errors. Unrecognised errors become kind "unknown" with the original as cause. */
export function toInferenceError(err: unknown, source?: InferenceSourceValue, context?: "video"): InferenceError {
  if (err instanceof InferenceError) return err;
  const message = err instanceof Error ? err.message : String(err);
  const kind = context === "video" ? classifyForVideo(err) : classify(err);
  return new InferenceError(kind, message, { cause: err, source, context });
}

/** One-line-plus-hint rendering for UI/logs. */
export function formatInferenceError(err: unknown): string {
  const e = toInferenceError(err);
  return `InferenceError[${e.kind}]${e.retryable ? " (retryable)" : ""}: ${e.message}${e.hint ? `\nHint: ${e.hint}` : ""}`;
}

/**
 * True for errors that did not come from our code or the Firebase SDK's own AIError (which covers cloud HTTP/network
 * failures): in @firebase/ai 3.1.0 the on-device adapter does not catch Chrome's exceptions, so they propagate raw.
 */
export function isOnDeviceOrigin(err: unknown): boolean {
  if (err instanceof AIError || err instanceof InferenceError) return false;
  if (!(err instanceof Error)) return true;
  return !err.message.toLowerCase().startsWith("firebase config incomplete");
}

/** Learner-readable reason for moving a request from the on-device model to the cloud. */
export function onDeviceFailureReason(err: InferenceError): string {
  const cause = err.cause;
  if (cause instanceof Error && cause.name === "QuotaExceededError") {
    return "the request was too large for the on-device model";
  }
  return `the on-device model failed (${cause instanceof Error ? cause.name : "unknown error"})`;
}
