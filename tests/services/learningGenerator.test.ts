import { InferenceMode } from "firebase/ai";
import type { InferenceModeValue } from "../../src/types/inference";

const generateJson = vi.fn();
vi.mock("../../src/services/inference/hybridInference", () => ({
  generateJson: (...args: unknown[]) => generateJson(...args),
}));

import { createHybridGenerator } from "../../src/services/learningGenerator";
import { createInferenceModeStore } from "../../src/utils/inferenceModeStore";

const request = { system: "SYS", prompt: "PROMPT", schema: { type: "object" }, validate: (v: unknown) => v };

beforeEach(() => {
  generateJson.mockReset();
  generateJson.mockResolvedValue({ data: { ok: 1 }, source: "on_device" });
});

describe("createHybridGenerator", () => {
  it.each([
    ["prefer_on_device", InferenceMode.PREFER_ON_DEVICE],
    ["only_on_device", InferenceMode.ONLY_ON_DEVICE],
    ["only_in_cloud", InferenceMode.ONLY_IN_CLOUD],
  ] as const)("maps app mode %s to the SDK mode", async (appMode, sdkMode) => {
    await createHybridGenerator(() => appMode)(request);
    expect(generateJson).toHaveBeenCalledWith("PROMPT", request.schema, request.validate, { systemPrompt: "SYS", mode: sdkMode });
    expect(sdkMode).toBe(appMode); // app values are the SDK's constants
  });

  it("reads the learner's mode at request time, so it only changes when the learner changes it", async () => {
    const store = createInferenceModeStore();
    const generate = createHybridGenerator(store.get);
    await generate(request);
    store.set("only_on_device");
    await generate(request);
    await generate(request);
    const modes = generateJson.mock.calls.map((c) => c[3].mode);
    expect(modes).toEqual([InferenceMode.PREFER_ON_DEVICE, InferenceMode.ONLY_ON_DEVICE, InferenceMode.ONLY_ON_DEVICE]);
  });

  it("passes the source through unchanged, including unknown", async () => {
    for (const source of ["on_device", "in_cloud", "unknown"]) {
      generateJson.mockResolvedValueOnce({ data: 1, source });
      expect((await createHybridGenerator(() => "prefer_on_device")(request)).source).toBe(source);
    }
  });

  it("reports the fallback reason only when the inference layer supplied one", async () => {
    generateJson.mockResolvedValueOnce({ data: 1, source: "in_cloud", fallback: { from: "on_device", reason: "too big" } });
    const withReason = await createHybridGenerator(() => "prefer_on_device")(request);
    expect(withReason).toEqual({ data: 1, source: "in_cloud", fallbackReason: "too big" });

    generateJson.mockResolvedValueOnce({ data: 1, source: "in_cloud" });
    const without = await createHybridGenerator(() => "prefer_on_device")(request);
    expect(without).not.toHaveProperty("fallbackReason");
  });

  it("maps media to the inference layer's video option, only when present", async () => {
    const generate = createHybridGenerator(() => "prefer_on_device");
    await generate({ ...request, media: { type: "youtube", url: "https://www.youtube.com/watch?v=9hE5-98ZeCg" } });
    expect(generateJson.mock.calls[0][3]).toMatchObject({ video: { url: "https://www.youtube.com/watch?v=9hE5-98ZeCg" }, mode: InferenceMode.PREFER_ON_DEVICE });
    await generate(request);
    expect(generateJson.mock.calls[1][3]).not.toHaveProperty("video");
  });

  it("passes the learner's mode untouched when media is present (the inference layer enforces cloud-only)", async () => {
    for (const mode of ["prefer_on_device", "only_on_device", "only_in_cloud"] as const) {
      generateJson.mockClear();
      await createHybridGenerator(() => mode)({ ...request, media: { type: "youtube", url: "https://www.youtube.com/watch?v=9hE5-98ZeCg" } });
      expect(generateJson.mock.calls[0][3].mode).toBe(mode);
    }
  });

  it("propagates errors untouched", async () => {
    const err = new Error("boom");
    generateJson.mockRejectedValueOnce(err);
    await expect(createHybridGenerator(() => "only_in_cloud" as InferenceModeValue)(request)).rejects.toBe(err);
  });
});
