import { InferenceMode } from "firebase/ai";
import type { InferenceModeValue, JsonSchema } from "../types/inference";
import type { StructuredGenerator } from "../types/learning";
import { generateJson } from "./inference/hybridInference";

// App-level mode values are the SDK's InferenceMode constants; keep them in lockstep.
const SDK_MODE: Record<InferenceModeValue, InferenceMode> = {
  prefer_on_device: InferenceMode.PREFER_ON_DEVICE,
  only_on_device: InferenceMode.ONLY_ON_DEVICE,
  only_in_cloud: InferenceMode.ONLY_IN_CLOUD,
};

/**
 * Binds the learning engine to hybrid inference. The mode is read per request from the learner's choice
 * (`getMode`), and is never changed here. Fallback to the cloud happens only under PREFER_ON_DEVICE and is
 * reported as `fallbackReason`.
 */
export const createHybridGenerator =
  (getMode: () => InferenceModeValue): StructuredGenerator =>
  async ({ system, prompt, schema, validate, media }) => {
    const { data, source, fallback } = await generateJson(prompt, schema as JsonSchema, validate, {
      systemPrompt: system,
      mode: SDK_MODE[getMode()],
      ...(media && { video: { url: media.url } }),
    });
    return { data, source, ...(fallback && { fallbackReason: fallback.reason }) };
  };
