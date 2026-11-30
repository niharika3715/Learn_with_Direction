import { InferenceMode } from "firebase/ai";
import type {
  InferenceFallback,
  InferenceMeta,
  InferenceOptions,
  InferenceSourceValue,
  JsonResult,
  JsonSchema,
  TextResult,
} from "../../types/inference";
import { onDeviceFit } from "../../utils/tokens";
import { InferenceError, isOnDeviceOrigin, onDeviceFailureReason, toInferenceError } from "./errors";
import { parseModelJson } from "./jsonOutput";
import { DEFAULT_MODE, getModel, type ModelConfig } from "./modelCache";
import { assertVideoCloudOnly, hasVideoPart, youtubeVideoPart, type ModelInput } from "./video";

export { InferenceError, formatInferenceError } from "./errors";

const DEFAULT_EXPECTED_OUTPUT_TOKENS = 1500;

/** Chrome Prompt API state, independent of Firebase. Uses the same text-only options as the SDK request. */
export async function promptApiAvailability(): Promise<string> {
  if (typeof LanguageModel === "undefined") return "LanguageModel not defined";
  return LanguageModel.availability({
    expectedInputs: [{ type: "text", languages: ["en"] }],
    expectedOutputs: [{ type: "text", languages: ["en"] }],
  });
}

/** Must be called from a user gesture (click). Starts the Gemini Nano download if needed. */
export function initializeDeviceModel(onProgress: (fraction: number) => void): Promise<void> {
  return getModel({ mode: InferenceMode.PREFER_ON_DEVICE }).initializeDeviceModel(onProgress);
}

/** Normalises response.inferenceSource; anything other than the two known values is "unknown". */
export function toSource(value: string | undefined): InferenceSourceValue {
  return value === "on_device" || value === "in_cloud" ? value : "unknown";
}

/**
 * One single-turn request. A new prompt string goes to the SDK every time: no conversation history is
 * ever sent, which matches the on-device limits (single-turn only, no chat).
 */
async function run(input: ModelInput, config: ModelConfig) {
  const video = hasVideoPart(input);
  try {
    assertVideoCloudOnly(input, config.mode);
    const { response } = await getModel(config).generateContent(input);
    return { raw: response.text(), source: toSource(response.inferenceSource) };
  } catch (e) {
    // Chrome's own exceptions (e.g. QuotaExceededError) surface raw from the SDK; keep their origin explicit.
    if (config.mode !== InferenceMode.ONLY_IN_CLOUD && isOnDeviceOrigin(e)) {
      throw new InferenceError("on-device-error", e instanceof Error ? e.message : String(e), {
        cause: e,
        source: "on_device",
      });
    }
    throw toInferenceError(e, undefined, video ? "video" : undefined);
  }
}

interface Outcome<T> {
  value: T;
  raw: string;
  meta: InferenceMeta;
}

/**
 * Runs a request and applies the fallback policy. Behaviour by mode (Firebase docs and @firebase/ai source):
 * - PREFER_ON_DEVICE: the SDK uses on-device only when the model is `available` and the request is compatible
 *   (unsupported inputs, no model yet: cloud, reported as source "in_cloud"). Beyond that SDK behaviour, WE also
 *   move to the cloud (once; `cloudFallback` default true) when the estimated prompt exceeds the on-device budget,
 *   when the on-device call throws at runtime, or when its JSON output fails validation. The result's `fallback`
 *   records why. The cloud answer's `source` is whatever the SDK reports.
 * - ONLY_ON_DEVICE: no fallback; throws "prompt-api-unavailable" when the model is unusable.
 * - ONLY_IN_CLOUD / PREFER_IN_CLOUD: never routed to on-device by us.
 */
async function execute<T>(
  prompt: string,
  options: InferenceOptions,
  schema: JsonSchema | undefined,
  finish: (raw: string, source: InferenceSourceValue) => T,
): Promise<Outcome<T>> {
  const start = performance.now();
  const requestedMode = options.mode ?? DEFAULT_MODE;
  const config: ModelConfig = { mode: requestedMode, systemPrompt: options.systemPrompt, schema };

  if (options.video) {
    // Video is cloud-only. The learner's mode is respected, never rewritten: ONLY_ON_DEVICE is refused (no SDK
    // call), every other mode is served by the cloud model with no on-device attempt and no fallback logic.
    if (requestedMode === InferenceMode.ONLY_ON_DEVICE) {
      throw new InferenceError("video-requires-cloud", "Video analysis can't run on-device.", { context: "video" });
    }
    const r = await run([youtubeVideoPart(options.video.url), prompt], { ...config, mode: InferenceMode.ONLY_IN_CLOUD });
    return {
      value: finish(r.raw, r.source),
      raw: r.raw,
      meta: { source: r.source, requestedMode, latencyMs: Math.round(performance.now() - start) },
    };
  }
  const done = (raw: string, source: InferenceSourceValue, fallback?: InferenceFallback): Outcome<T> => ({
    value: finish(raw, source),
    raw,
    meta: { source, requestedMode, latencyMs: Math.round(performance.now() - start), ...(fallback && { fallback }) },
  });

  const canFallback = requestedMode === InferenceMode.PREFER_ON_DEVICE && options.cloudFallback !== false;
  const toCloud = async (reason: string) => {
    const r = await run(prompt, { ...config, mode: InferenceMode.ONLY_IN_CLOUD });
    return done(r.raw, r.source, { from: "on_device", reason });
  };

  if (!canFallback) {
    const r = await run(prompt, config);
    return done(r.raw, r.source);
  }

  const fit = onDeviceFit(
    [options.systemPrompt ?? "", prompt, schema ? JSON.stringify(schema) : ""],
    options.expectedOutputTokens ?? DEFAULT_EXPECTED_OUTPUT_TOKENS,
  );
  if (!fit.fits) return toCloud(`the request is too large for the on-device model (about ${fit.estimated} tokens estimated)`);

  let r: Awaited<ReturnType<typeof run>>;
  try {
    r = await run(prompt, config);
  } catch (e) {
    if (e instanceof InferenceError && e.kind === "on-device-error") return toCloud(onDeviceFailureReason(e));
    throw e;
  }

  try {
    return done(r.raw, r.source);
  } catch (e) {
    if (r.source === "on_device" && e instanceof InferenceError && e.kind === "invalid-json") {
      return toCloud("the on-device reply was not in the requested format");
    }
    throw e;
  }
}

/** Single-turn text. See `execute` for mode and fallback behaviour. The actual path taken is always in `source`. */
export async function generateText(prompt: string, options: InferenceOptions = {}): Promise<TextResult> {
  const { value, meta } = await execute(prompt, options, undefined, (raw) => raw);
  return { text: value, ...meta };
}

/**
 * Single-turn structured output. `schema` is applied to both cloud (responseMimeType + responseSchema)
 * and on-device (responseConstraint). The output is always parsed and passed through `validate`
 * (which should throw on mismatch); failures raise InferenceError "invalid-json" carrying the raw output.
 */
export async function generateJson<T>(
  prompt: string,
  schema: JsonSchema,
  validate: (value: unknown) => T,
  options: InferenceOptions = {},
): Promise<JsonResult<T>> {
  const { value, raw, meta } = await execute(prompt, options, schema, (text, source) => parseModelJson(text, validate, source));
  return { data: value, raw, ...meta };
}
