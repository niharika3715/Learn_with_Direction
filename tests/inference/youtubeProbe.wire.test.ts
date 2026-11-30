// Runs the probe through the REAL Firebase AI SDK with only the network stubbed, and inspects the HTTP request the SDK
// builds. The stubbed reply is canned test data used to let the call finish; no assertion treats it as model output.
//
// The SDK ships two builds. Vitest resolves the Node build, which has no on-device (Chrome) support at all, so
// without the substitution below the "never uses on-device" assertions would be vacuous. This file therefore swaps
// in the browser build (the one Vite bundles for the app) and proves it is active with the control tests at the bottom.
import { initializeApp } from "firebase/app";

const browserBuild = await vi.hoisted(async () => {
  const { createRequire } = await import("node:module");
  const { dirname, join } = await import("node:path");
  return join(dirname(createRequire(import.meta.url).resolve("@firebase/ai/package.json")), "dist/esm/index.esm.js");
});
vi.mock("firebase/ai", async () => await import(/* @vite-ignore */ browserBuild));

import { getAI, GoogleAIBackend } from "firebase/ai";

const sdkAi = getAI(initializeApp({ apiKey: "test-api-key", projectId: "test-project", appId: "1:2:web:3" }, "probe-wire"), {
  backend: new GoogleAIBackend(),
});
vi.mock("../../src/firebase/ai", () => ({ getAiInstance: () => sdkAi }));

import { clearModelCache } from "../../src/services/inference/modelCache";
import { runYouTubeProbe } from "../../src/services/inference/youtubeProbe";

const URL_OK = "https://www.youtube.com/watch?v=9hE5-98ZeCg";
type Call = { url: string; body: any };
const calls: Call[] = [];
const languageModel = { availability: vi.fn(), create: vi.fn() };

function stubNetwork(status = 200, payload: unknown = { candidates: [{ content: { role: "model", parts: [{ text: "stub" }] }, finishReason: "STOP" }] }) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
      calls.push({ url: String(url), body: JSON.parse(String(init?.body)) });
      return new Response(JSON.stringify(payload), { status, headers: { "content-type": "application/json" } });
    }),
  );
}

beforeEach(() => {
  calls.length = 0;
  clearModelCache();
  languageModel.availability.mockReset().mockResolvedValue("available");
  languageModel.create.mockReset();
  vi.stubGlobal("LanguageModel", languageModel);
  stubNetwork();
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("what the real SDK sends for the YouTube probe", () => {
  it("POSTs generateContent to the Firebase AI Logic endpoint with the YouTube URL as a fileData part before the prompt", async () => {
    const result = await runYouTubeProbe({ url: URL_OK, prompt: "Summarize." });

    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe("https://firebasevertexai.googleapis.com/v1beta/projects/test-project/models/gemini-3.5-flash-lite:generateContent");
    expect(calls[0].body.contents).toEqual([
      {
        role: "user",
        parts: [{ fileData: { mimeType: "video/mp4", fileUri: URL_OK } }, { text: "Summarize." }],
      },
    ]);
    // Test plumbing only: the SDK labels a cloud call as in_cloud.
    expect(result.inferenceSource).toBe("in_cloud");
  });

  it("never touches Chrome's on-device model, even though it reports `available`", async () => {
    await runYouTubeProbe({ url: URL_OK });
    expect(languageModel.availability).not.toHaveBeenCalled();
    expect(languageModel.create).not.toHaveBeenCalled();
    expect(calls).toHaveLength(1);
  });

  it("surfaces an HTTP error from the API unmodified", async () => {
    stubNetwork(400, { error: { code: 400, message: "Video unavailable (example)", status: "INVALID_ARGUMENT" } });
    const err = await runYouTubeProbe({ url: URL_OK }).catch((e) => e);
    expect(err.name).toBe("FirebaseError");
    expect(err.message).toContain("Video unavailable (example)");
    expect(err.customErrorData).toMatchObject({ status: 400 });
    expect(calls).toHaveLength(1); // no retry, no fallback
  });
});

describe("control: why the probe must force cloud-only (SDK behaviour, same environment)", () => {
  it("the on-device spy is wired up: a text request under PREFER_ON_DEVICE does consult Chrome's model", async () => {
    const { InferenceMode } = await import("firebase/ai");
    const { getModel } = await import("../../src/services/inference/modelCache");
    languageModel.create.mockRejectedValue(new Error("stop here: spy reached"));
    await getModel({ mode: InferenceMode.PREFER_ON_DEVICE }).generateContent("hi").catch(() => undefined);
    expect(languageModel.availability).toHaveBeenCalled();
  });

  it("under PREFER_ON_DEVICE the SDK would send a fileData part to the on-device path instead of falling back to the cloud", async () => {
    const { InferenceMode } = await import("firebase/ai");
    const { getModel } = await import("../../src/services/inference/modelCache");
    languageModel.create.mockResolvedValue({ destroy: vi.fn(), prompt: vi.fn() });
    const part = { type: "fileData" as const, fileData: { mimeType: "video/mp4", fileUri: URL_OK } };
    const err = await getModel({ mode: InferenceMode.PREFER_ON_DEVICE }).generateContent([part, "Summarize."]).catch((e) => e);
    expect(languageModel.create).toHaveBeenCalled(); // on-device was chosen for the video request
    expect(err?.code).toBe("request-error"); // ...and it failed: no cloud fallback
    expect(calls).toHaveLength(0);
  });
});

describe("M7: the product's video analysis through the real SDK (network stubbed)", () => {
  it("sends the YouTube URL as a fileData part with structured-output config, and never consults the on-device model, even in the default mode with a ready model", async () => {
    const { generateJson } = await import("../../src/services/inference/hybridInference");
    stubNetwork(200, { candidates: [{ content: { role: "model", parts: [{ text: '{"n": 1}' }] }, finishReason: "STOP" }] });
    const schema = { type: "object", properties: { n: { type: "number" } }, required: ["n"] } as never;

    // default mode is PREFER_ON_DEVICE and Chrome's model reports `available`
    const r = await generateJson("PROMPT", schema, (v) => v as { n: number }, { video: { url: URL_OK }, systemPrompt: "SYS" });

    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe("https://firebasevertexai.googleapis.com/v1beta/projects/test-project/models/gemini-3.5-flash-lite:generateContent");
    expect(calls[0].body.contents).toEqual([
      { role: "user", parts: [{ fileData: { mimeType: "video/mp4", fileUri: URL_OK } }, { text: "PROMPT" }] },
    ]);
    expect(calls[0].body.generationConfig).toMatchObject({ responseMimeType: "application/json" });
    expect(calls[0].body.generationConfig.responseSchema).toBeDefined();
    expect(calls[0].body.systemInstruction).toBeDefined();
    expect(languageModel.availability).not.toHaveBeenCalled();
    expect(languageModel.create).not.toHaveBeenCalled();
    expect(r.requestedMode).toBe("prefer_on_device");
    expect(r.source).toBe("in_cloud"); // reported by the SDK for a cloud call (test plumbing only)
  });

  it("ONLY_ON_DEVICE with a video makes no network call and no on-device call", async () => {
    const { generateJson } = await import("../../src/services/inference/hybridInference");
    const err = await generateJson("p", {} as never, (v) => v, { video: { url: URL_OK }, mode: "only_on_device" as never }).catch((e) => e);
    expect(err.kind).toBe("video-requires-cloud");
    expect(calls).toHaveLength(0);
    expect(languageModel.availability).not.toHaveBeenCalled();
    expect(languageModel.create).not.toHaveBeenCalled();
  });
});
