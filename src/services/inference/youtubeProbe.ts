// ISOLATED DIAGNOSTIC PROBE. Delete this file, its test, and <YouTubeProbe /> in InferenceSpike to remove it.
//
// Purpose: find out, with a real YouTube URL, whether Gemini accepts the YouTube URL as a `fileData` part through
// Firebase AI Logic. The Firebase docs say YouTube URLs are supported but show no Web example, and the SDK types
// `FileData` as a Cloud Storage file, so the part format below is a PROPOSAL until a real request succeeds.
import { InferenceMode, type FileDataPart } from "firebase/ai";
import { DEFAULT_CLOUD_MODEL, getModel } from "./modelCache";

/** UNVERIFIED. The SDK requires a mimeType; the docs don't say what to use for a YouTube URL. */
export const YOUTUBE_PROBE_MIME_TYPE = "video/mp4";
export const YOUTUBE_PROBE_DEFAULT_PROMPT =
  "Summarize this video in 3 sentences. Mention both what is said and what is shown.";

/** The probe is always cloud-only. This is a literal, not a parameter, so it cannot be overridden by callers. */
const PROBE_MODE = InferenceMode.ONLY_IN_CLOUD;

export interface YouTubeProbeRequest {
  model: string;
  mode: typeof PROBE_MODE;
  /** Exactly what is passed to GenerativeModel.generateContent: the video part first, then the text prompt. */
  parts: [FileDataPart, string];
}

const YOUTUBE_HOSTS = new Set(["youtube.com", "www.youtube.com", "m.youtube.com", "youtu.be"]);

export class ProbeInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ProbeInputError";
  }
}

/**
 * Minimal guard so an arbitrary URL is never sent to the model. The URL is otherwise passed through unchanged
 * (no normalisation) so URL forms can be compared. The full parser is part of the later M7 work.
 */
export function assertYouTubeUrl(input: string): string {
  const raw = input.trim();
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new ProbeInputError("Not a valid URL.");
  }
  if (url.protocol !== "https:") throw new ProbeInputError("The URL must start with https://");
  if (url.username || url.password) throw new ProbeInputError("URLs with credentials are not accepted.");
  if (!YOUTUBE_HOSTS.has(url.hostname.toLowerCase())) {
    throw new ProbeInputError("Not a YouTube URL (expected youtube.com, m.youtube.com or youtu.be).");
  }
  return raw;
}

export function buildYouTubeProbeRequest(
  url: string,
  prompt: string = YOUTUBE_PROBE_DEFAULT_PROMPT,
  mimeType: string = YOUTUBE_PROBE_MIME_TYPE,
): YouTubeProbeRequest {
  return {
    model: DEFAULT_CLOUD_MODEL,
    mode: PROBE_MODE,
    parts: [{ type: "fileData", fileData: { mimeType, fileUri: url } }, prompt],
  };
}

export interface YouTubeProbeInput {
  url: string;
  prompt?: string;
  /** Diagnostic override for trying other MIME types; defaults to YOUTUBE_PROBE_MIME_TYPE. */
  mimeType?: string;
}

export interface YouTubeProbeResult {
  request: YouTubeProbeRequest;
  /** As reported by the SDK on the response; undefined if the SDK reported nothing. Never filled in by us. */
  inferenceSource: string | undefined;
  /** response.text(), or null if the SDK threw while reading it (e.g. blocked); see textError. */
  text: string | null;
  textError?: string;
  /** The response fields exactly as returned (candidates, promptFeedback, usageMetadata). */
  raw: { candidates: unknown; promptFeedback: unknown; usageMetadata: unknown };
  latencyMs: number;
}

/**
 * Sends the YouTube URL to Gemini through the app's existing Firebase AI Logic setup (so App Check applies).
 * Cloud-only: the model is created with ONLY_IN_CLOUD and no on-device attempt or fallback is possible.
 * API errors are NOT caught or reclassified: they propagate exactly as the SDK threw them.
 */
export async function runYouTubeProbe(input: YouTubeProbeInput): Promise<YouTubeProbeResult> {
  const url = assertYouTubeUrl(input.url);
  const request = buildYouTubeProbeRequest(url, input.prompt?.trim() || undefined, input.mimeType?.trim() || undefined);
  const start = performance.now();
  const { response } = await getModel({ mode: request.mode }).generateContent(request.parts);

  let text: string | null = null;
  let textError: string | undefined;
  try {
    text = response.text();
  } catch (e) {
    textError = e instanceof Error ? `${e.name}: ${e.message}` : String(e);
  }
  return {
    request,
    inferenceSource: response.inferenceSource,
    text,
    ...(textError && { textError }),
    raw: { candidates: response.candidates, promptFeedback: response.promptFeedback, usageMetadata: response.usageMetadata },
    latencyMs: Math.round(performance.now() - start),
  };
}

/** Everything useful about an error, unmodified, as pretty JSON: name, code, message, HTTP status, API error details. */
export function describeProbeError(err: unknown): string {
  if (!(err instanceof Error)) return JSON.stringify({ thrown: String(err) }, null, 2);
  const e = err as Error & { code?: string; customErrorData?: unknown; cause?: unknown };
  return JSON.stringify(
    {
      name: e.name,
      code: e.code,
      message: e.message,
      customErrorData: e.customErrorData,
      cause: e.cause instanceof Error ? `${e.cause.name}: ${e.cause.message}` : e.cause,
    },
    null,
    2,
  );
}
