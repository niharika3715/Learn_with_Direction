import { LearningError, ValidationError } from "../learning";
import { toInferenceError } from "../services/inference/errors";
import type { InferenceErrorKind } from "../types/inference";

export interface UiError {
  title: string;
  message: string;
  hint?: string;
}

const TITLES: Record<InferenceErrorKind, string> = {
  config: "Firebase is not configured",
  "app-check": "App Check blocked the request",
  "api-not-enabled": "Firebase AI Logic is not enabled",
  "prompt-api-unavailable": "On-device model unavailable",
  unsupported: "Request not supported",
  quota: "Rate limit reached",
  network: "Network problem",
  blocked: "Response blocked by safety filters",
  "invalid-json": "The model returned unusable output",
  "on-device-error": "The on-device model failed",
  "video-requires-cloud": "Video analysis needs the cloud",
  "video-unavailable": "Couldn't analyse this video",
  unknown: "Something went wrong",
};

/** Maps any error from the engine or inference layer to text safe to show a learner. */
export function describeError(err: unknown): UiError {
  if (err instanceof LearningError) return { title: "Check your input", message: err.message };
  if (err instanceof ValidationError) {
    return { title: TITLES["invalid-json"], message: "The model's reply did not match the expected format.", hint: "Try again." };
  }
  const e = toInferenceError(err);
  // A 403 on a video request may be App Check or the video itself, so don't title it as an App Check failure.
  const title = e.context === "video" && e.kind === "app-check" ? "The request was refused (403)" : TITLES[e.kind];
  return { title, message: e.message, hint: e.hint };
}
