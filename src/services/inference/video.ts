import { InferenceMode, type FileDataPart, type Part } from "firebase/ai";
import { parseYouTubeUrl } from "../../utils/youtube";
import { InferenceError } from "./errors";

/**
 * Part format and MIME type match what the dev-only probe (youtubeProbe.ts) sent to Gemini; the probe run was
 * reported successful by the project owner, and the SDK's wire body is captured in tests/inference/*.wire.test.ts.
 */
export const YOUTUBE_VIDEO_MIME_TYPE = "video/mp4";

/** Re-validates the URL (defence in depth: only YouTube watch URLs rebuilt from a video id are ever sent). */
export function youtubeVideoPart(url: string): FileDataPart {
  const parsed = parseYouTubeUrl(url);
  if (!parsed.ok) throw new InferenceError("video-unavailable", parsed.message, { context: "video" });
  return { type: "fileData", fileData: { mimeType: YOUTUBE_VIDEO_MIME_TYPE, fileUri: parsed.video.url } };
}

export type ModelInput = string | Array<string | Part>;

export function hasVideoPart(input: ModelInput): boolean {
  return Array.isArray(input) && input.some((p) => typeof p !== "string" && p.type === "fileData");
}

/**
 * Last line of defence: a video part must never reach a model that could run on-device. The SDK does not reject
 * `fileData` for on-device (it fails with `request-error` instead of falling back), so we guarantee it ourselves.
 */
export function assertVideoCloudOnly(input: ModelInput, mode: InferenceMode): void {
  if (hasVideoPart(input) && mode !== InferenceMode.ONLY_IN_CLOUD) {
    throw new InferenceError("video-requires-cloud", "Refusing to send a video request to a model that is not cloud-only.", {
      context: "video",
    });
  }
}
