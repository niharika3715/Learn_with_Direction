import type { InferenceMode, SchemaRequest } from "firebase/ai";

/** What the SDK reports on response.inferenceSource, or "unknown" when it reports nothing. */
export type InferenceSourceValue = "on_device" | "in_cloud" | "unknown";

/** Modes the app exposes. The values equal the SDK's InferenceMode constants (checked against the typings). */
export type InferenceModeValue = "prefer_on_device" | "only_on_device" | "only_in_cloud";

export interface InferenceOptions {
  /** Defaults to PREFER_ON_DEVICE. ONLY_ON_DEVICE throws if the model is unavailable; PREFER_* falls back to cloud. */
  mode?: InferenceMode;
  /** Applied to both paths: cloud `systemInstruction` and on-device `initialPrompts` (the SDK does not carry one to the other). */
  systemPrompt?: string;
  /**
   * Only applies to PREFER_ON_DEVICE; default true. When the on-device attempt fails at runtime (e.g. the
   * request exceeds the model's context window) or returns output that fails JSON validation, the request is
   * retried once on the cloud model. The SDK itself only falls back before an on-device call starts.
   */
  cloudFallback?: boolean;
  /** Reply size assumed when deciding whether a prompt fits the on-device budget. Default 1500. */
  expectedOutputTokens?: number;
  /**
   * Attach a YouTube video (sent by URL as a `fileData` part). Video requests are cloud-only by construction:
   * ONLY_ON_DEVICE throws "video-requires-cloud"; PREFER_ON_DEVICE is served by the cloud model without any
   * on-device attempt; the learner's chosen mode is never rewritten (see `requestedMode` on the result).
   */
  video?: { url: string };
}

/** Set when the result came from the cloud because on-device was tried, skipped, or rejected by us. */
export interface InferenceFallback {
  from: "on_device";
  /** Learner-readable, e.g. "the request was too large for the on-device model". */
  reason: string;
}

export interface InferenceMeta {
  source: InferenceSourceValue;
  requestedMode: InferenceMode;
  /** Total time including a failed on-device attempt, if any. */
  latencyMs: number;
  /** Present only when WE moved a PREFER_ON_DEVICE request to the cloud. SDK-internal fallback shows only as source. */
  fallback?: InferenceFallback;
}

export interface TextResult extends InferenceMeta {
  text: string;
}

export interface JsonResult<T> extends InferenceMeta {
  data: T;
  /** Raw model output, kept for debugging. */
  raw: string;
}

/**
 * Plain schema object in the SDK's `SchemaRequest` shape (type/properties/required/nullable...).
 * The same object is sent as cloud `responseSchema` and on-device `responseConstraint`, as in the
 * official hybrid structured-output example. `responseJsonSchema` is intentionally not used (unverified).
 */
export type JsonSchema = SchemaRequest;

export type InferenceErrorKind =
  | "config" // missing/invalid Firebase config or API key
  | "app-check" // App Check token missing/rejected (HTTP 403 family)
  | "api-not-enabled" // Firebase AI Logic / Gemini API not enabled for the project
  | "prompt-api-unavailable" // Chrome on-device model/API not usable (ONLY_ON_DEVICE path)
  | "unsupported" // feature unsupported for the selected mode
  | "quota" // rate limit / quota
  | "network" // cloud request could not be made
  | "blocked" // response blocked by safety filters
  | "invalid-json" // structured output unparsable or failed validation
  | "video-requires-cloud" // a video request was made in ONLY_ON_DEVICE mode
  | "video-unavailable" // the API could not use the video (private, deleted, restricted, unsupported, bad request)
  | "on-device-error" // the on-device model threw while running a request (e.g. QuotaExceededError)
  | "unknown";
