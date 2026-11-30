import { InferenceMode } from "firebase/ai";
import type { JsonSchema } from "../../src/types/inference";

const getGenerativeModel = vi.fn(() => ({}));
vi.mock("firebase/ai", async (importOriginal) => ({
  ...(await importOriginal<typeof import("firebase/ai")>()),
  getGenerativeModel: (...args: unknown[]) => (getGenerativeModel as (...a: unknown[]) => unknown)(...args),
}));
vi.mock("../../src/firebase/ai", () => ({ getAiInstance: () => ({ fake: "ai" }) }));

import {
  buildHybridParams,
  cacheKey,
  clearModelCache,
  DEFAULT_CLOUD_MODEL,
  getModel,
} from "../../src/services/inference/modelCache";

const schema: JsonSchema = { type: "object", properties: { a: { type: "string" } }, required: ["a"] };
const mode = InferenceMode.PREFER_ON_DEVICE;

beforeEach(() => {
  clearModelCache();
  getGenerativeModel.mockClear();
});

describe("model cache", () => {
  it("reuses the instance for an identical config", () => {
    expect(getModel({ mode, systemPrompt: "s", schema })).toBe(getModel({ mode, systemPrompt: "s", schema: { ...schema } }));
    expect(getGenerativeModel).toHaveBeenCalledTimes(1);
  });

  it("creates separate instances when mode, system prompt or schema differ", () => {
    getModel({ mode });
    getModel({ mode: InferenceMode.ONLY_IN_CLOUD });
    getModel({ mode, systemPrompt: "s" });
    getModel({ mode, schema });
    getModel({ mode, schema: { ...schema, required: [] } });
    expect(getGenerativeModel).toHaveBeenCalledTimes(5);
  });

  it("builds distinct keys", () => {
    expect(cacheKey({ mode })).not.toBe(cacheKey({ mode, systemPrompt: "x" }));
    expect(cacheKey({ mode, schema })).not.toBe(cacheKey({ mode }));
  });
});

describe("buildHybridParams", () => {
  it("plain text: no system prompt, no schema", () => {
    const p = buildHybridParams({ mode });
    expect(p.mode).toBe("prefer_on_device");
    expect(p.inCloudParams).toEqual({ model: DEFAULT_CLOUD_MODEL });
    expect(p.onDeviceParams?.promptOptions).toBeUndefined();
    expect(p.onDeviceParams?.createOptions?.initialPrompts).toBeUndefined();
    expect(p.onDeviceParams?.createOptions?.expectedInputs).toEqual([{ type: "text", languages: ["en"] }]);
  });

  it("system prompt goes to cloud systemInstruction and on-device initialPrompts", () => {
    const p = buildHybridParams({ mode, systemPrompt: "Be brief." });
    expect(p.inCloudParams?.systemInstruction).toBe("Be brief.");
    expect(p.onDeviceParams?.createOptions?.initialPrompts).toEqual([
      { role: "system", content: [{ type: "text", value: "Be brief." }] },
    ]);
  });

  it("schema goes to cloud responseSchema (+JSON mime type) and on-device responseConstraint", () => {
    const p = buildHybridParams({ mode, schema });
    expect(p.inCloudParams?.generationConfig).toEqual({ responseMimeType: "application/json", responseSchema: schema });
    expect(p.inCloudParams?.generationConfig?.responseJsonSchema).toBeUndefined();
    expect(p.onDeviceParams?.promptOptions).toEqual({ responseConstraint: schema });
  });
});
