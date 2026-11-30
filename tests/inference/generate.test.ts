import { AIError, AIErrorCode, InferenceMode } from "firebase/ai";
import type { JsonSchema } from "../../src/types/inference";

const generateContent = vi.fn();
vi.mock("../../src/services/inference/modelCache", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/services/inference/modelCache")>()),
  getModel: () => ({ generateContent }),
}));

import { InferenceError } from "../../src/services/inference/errors";
import { generateJson, generateText, toSource } from "../../src/services/inference/hybridInference";

const reply = (text: string, inferenceSource?: string) => ({ response: { text: () => text, inferenceSource } });
const schema: JsonSchema = { type: "object", properties: { n: { type: "number" } }, required: ["n"] };
const validate = (v: unknown) => {
  if (typeof (v as { n?: unknown })?.n !== "number") throw new Error("n must be a number");
  return v as { n: number };
};

// Braces: a returned mock would be invoked by vitest as a cleanup hook.
beforeEach(() => {
  generateContent.mockReset();
});

describe("source handling", () => {
  it("normalises the SDK value", () => {
    expect(toSource("on_device")).toBe("on_device");
    expect(toSource("in_cloud")).toBe("in_cloud");
    expect(toSource(undefined)).toBe("unknown");
    expect(toSource("something_else")).toBe("unknown");
  });

  it.each([
    ["on_device", "on_device"],
    ["in_cloud", "in_cloud"],
    [undefined, "unknown"],
  ])("generateText reports %s as %s", async (sdk, expected) => {
    generateContent.mockResolvedValue(reply("hi", sdk));
    const r = await generateText("p");
    expect(r).toMatchObject({ text: "hi", source: expected, requestedMode: InferenceMode.PREFER_ON_DEVICE });
    expect(r.latencyMs).toBeGreaterThanOrEqual(0);
  });

  it("passes the requested mode through", async () => {
    generateContent.mockResolvedValue(reply("hi", "in_cloud"));
    expect((await generateText("p", { mode: InferenceMode.ONLY_IN_CLOUD })).requestedMode).toBe("only_in_cloud");
  });
});

describe("generateText errors", () => {
  it("wraps SDK errors as InferenceError with kind", async () => {
    generateContent.mockImplementation(async () => {
      throw new AIError(AIErrorCode.API_NOT_ENABLED, "Local LanguageModel API not available");
    });
    const err = await generateText("p").catch((e) => e);
    expect(err).toBeInstanceOf(InferenceError);
    expect(err.kind).toBe("prompt-api-unavailable");
  });
});

describe("generateJson", () => {
  it("parses and validates, reporting source and raw", async () => {
    generateContent.mockResolvedValue(reply('{"n": 3}', "on_device"));
    const r = await generateJson("p", schema, validate);
    expect(r).toMatchObject({ data: { n: 3 }, raw: '{"n": 3}', source: "on_device" });
  });

  it("accepts output wrapped in a markdown fence", async () => {
    generateContent.mockResolvedValue(reply('```json\n{"n": 1}\n```', "in_cloud"));
    expect((await generateJson("p", schema, validate)).data).toEqual({ n: 1 });
  });

  it("invalid JSON -> invalid-json, raw preserved, source kept, retryable", async () => {
    generateContent.mockResolvedValue(reply("not json at all", "on_device"));
    const err = await generateJson("p", schema, validate).catch((e) => e);
    expect(err).toBeInstanceOf(InferenceError);
    expect(err).toMatchObject({ kind: "invalid-json", raw: "not json at all", source: "on_device", retryable: true });
  });

  it("valid JSON failing validation -> invalid-json with raw preserved", async () => {
    generateContent.mockResolvedValue(reply('{"n": "x"}', "in_cloud"));
    const err = await generateJson("p", schema, validate).catch((e) => e);
    expect(err).toMatchObject({ kind: "invalid-json", raw: '{"n": "x"}', source: "in_cloud" });
    expect(err.message).toContain("n must be a number");
  });

  it("unknown source is preserved on validation errors", async () => {
    generateContent.mockResolvedValue(reply("{}", undefined));
    const err = await generateJson("p", schema, validate).catch((e) => e);
    expect(err.source).toBe("unknown");
  });

  it("SDK errors keep their own kind (not invalid-json)", async () => {
    generateContent.mockImplementation(async () => {
      throw new Error("Failed to fetch");
    });
    const err = await generateJson("p", schema, validate).catch((e) => e);
    expect(err).toBeInstanceOf(InferenceError);
    expect(err.kind).toBe("network");
  });
});
