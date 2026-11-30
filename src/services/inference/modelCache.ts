import {
  getGenerativeModel,
  InferenceMode,
  type GenerativeModel,
  type HybridParams,
} from "firebase/ai";
import { getAiInstance } from "../../firebase/ai";
import type { JsonSchema } from "../../types/inference";

/** SDK 13.x default hybrid cloud model (not exported by the SDK; inCloudParams requires an explicit model). */
export const DEFAULT_CLOUD_MODEL = "gemini-3.5-flash-lite";

const textEn = () => [{ type: "text" as const, languages: ["en"] }];

export interface ModelConfig {
  mode: InferenceMode;
  systemPrompt?: string;
  schema?: JsonSchema;
}

/**
 * Builds the HybridParams for a config. Both paths are always configured:
 * - cloud: systemInstruction + responseMimeType/responseSchema
 * - on-device: initialPrompts (system role) + promptOptions.responseConstraint
 * Expected inputs/outputs are text-only (en); the SDK default also expects image input.
 */
export function buildHybridParams({ mode, systemPrompt, schema }: ModelConfig): HybridParams {
  return {
    mode,
    inCloudParams: {
      model: DEFAULT_CLOUD_MODEL,
      ...(systemPrompt && { systemInstruction: systemPrompt }),
      ...(schema && { generationConfig: { responseMimeType: "application/json", responseSchema: schema } }),
    },
    onDeviceParams: {
      createOptions: {
        expectedInputs: textEn(),
        expectedOutputs: textEn(),
        ...(systemPrompt && {
          initialPrompts: [{ role: "system", content: [{ type: "text", value: systemPrompt }] }],
        }),
      },
      ...(schema && { promptOptions: { responseConstraint: schema } }),
    },
  };
}

/** Same mode + system prompt + schema => same instance. Schema identity is by JSON (key order matters). */
export function cacheKey({ mode, systemPrompt, schema }: ModelConfig): string {
  return JSON.stringify([mode, systemPrompt ?? null, schema ?? null]);
}

const models = new Map<string, GenerativeModel>();

export function getModel(config: ModelConfig): GenerativeModel {
  const key = cacheKey(config);
  let model = models.get(key);
  if (!model) {
    model = getGenerativeModel(getAiInstance(), buildHybridParams(config));
    models.set(key, model);
  }
  return model;
}

export function clearModelCache(): void {
  models.clear();
}

export const DEFAULT_MODE = InferenceMode.PREFER_ON_DEVICE;
