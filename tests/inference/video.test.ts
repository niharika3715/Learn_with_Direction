import { AIError, AIErrorCode, InferenceMode } from "firebase/ai";
import type { JsonSchema } from "../../src/types/inference";

type Reply = { response: { text: () => string; inferenceSource?: string } };
const calls: { mode: string; input: unknown }[] = [];
let handler: (input: unknown) => Promise<Reply> = async () => {
  throw new Error("no handler");
};

vi.mock("../../src/services/inference/modelCache", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/services/inference/modelCache")>()),
  getModel: (config: { mode: string }) => ({
    generateContent: (input: unknown) => {
      calls.push({ mode: config.mode, input });
      return handler(input);
    },
  }),
}));

import { InferenceError, toInferenceError } from "../../src/services/inference/errors";
import { generateJson, generateText } from "../../src/services/inference/hybridInference";
import { assertVideoCloudOnly, YOUTUBE_VIDEO_MIME_TYPE, youtubeVideoPart } from "../../src/services/inference/video";
import { buildYouTubeProbeRequest } from "../../src/services/inference/youtubeProbe";

const URL_OK = "https://www.youtube.com/watch?v=9hE5-98ZeCg";
const schema: JsonSchema = { type: "object", properties: { n: { type: "number" } }, required: ["n"] };
const validate = (v: unknown) => {
  if (typeof (v as { n?: unknown })?.n !== "number") throw new Error("n must be a number");
  return v as { n: number };
};
const reply = (text: string, inferenceSource?: string): Handler => async () => ({ response: { text: () => text, inferenceSource } });
type Handler = typeof handler;

beforeEach(() => {
  calls.length = 0;
  handler = reply('{"n": 1}', "in_cloud");
});

describe("video analysis request construction", () => {
  it("sends [fileData part, prompt] to a cloud-only model, in the same shape the verified probe used", async () => {
    const r = await generateJson("PROMPT", schema, validate, { video: { url: URL_OK }, systemPrompt: "SYS" });
    expect(calls).toHaveLength(1);
    expect(calls[0].mode).toBe(InferenceMode.ONLY_IN_CLOUD);
    expect(calls[0].input).toEqual([{ type: "fileData", fileData: { mimeType: "video/mp4", fileUri: URL_OK } }, "PROMPT"]);
    expect(r).toMatchObject({ data: { n: 1 }, source: "in_cloud" });
    // identical to what the diagnostics probe builds, so a probe success transfers to the product
    expect((calls[0].input as unknown[])[0]).toEqual(buildYouTubeProbeRequest(URL_OK).parts[0]);
    expect(YOUTUBE_VIDEO_MIME_TYPE).toBe(buildYouTubeProbeRequest(URL_OK).parts[0].fileData.mimeType);
  });

  it("rebuilds the URL from the video id: no extra parameters or other hosts ever reach the model", async () => {
    await generateJson("p", schema, validate, { video: { url: "https://youtu.be/9hE5-98ZeCg?t=9&list=x" } });
    expect((calls[0].input as any[])[0].fileData.fileUri).toBe(URL_OK);

    for (const bad of ["https://evil.example/watch?v=9hE5-98ZeCg", "gs://b/v.mp4", "javascript:alert(1)", ""]) {
      calls.length = 0;
      const err = await generateText("p", { video: { url: bad } }).catch((e) => e);
      expect(err).toBeInstanceOf(InferenceError);
      expect(err.kind).toBe("video-unavailable");
      expect(calls).toHaveLength(0);
    }
  });
});

describe("inference modes for video", () => {
  it("ONLY_ON_DEVICE: refused, zero SDK calls, and the error tells the learner what to do", async () => {
    const err = await generateJson("p", schema, validate, { video: { url: URL_OK }, mode: InferenceMode.ONLY_ON_DEVICE }).catch((e) => e);
    expect(err).toBeInstanceOf(InferenceError);
    expect(err.kind).toBe("video-requires-cloud");
    expect(err.retryable).toBe(false);
    expect(err.hint).toMatch(/Prefer on-device or Cloud only/);
    expect(calls).toHaveLength(0);
  });

  it("ONLY_IN_CLOUD: processed in the cloud", async () => {
    const r = await generateJson("p", schema, validate, { video: { url: URL_OK }, mode: InferenceMode.ONLY_IN_CLOUD });
    expect(calls.map((c) => c.mode)).toEqual([InferenceMode.ONLY_IN_CLOUD]);
    expect(r.requestedMode).toBe(InferenceMode.ONLY_IN_CLOUD);
    expect(r.fallback).toBeUndefined();
  });

  it("PREFER_ON_DEVICE (the default): served by the cloud with no on-device attempt, mode not rewritten, no fallback logic", async () => {
    const r = await generateJson("p", schema, validate, { video: { url: URL_OK } });
    expect(calls.map((c) => c.mode)).toEqual([InferenceMode.ONLY_IN_CLOUD]); // never a PREFER_ON_DEVICE model
    expect(r.requestedMode).toBe(InferenceMode.PREFER_ON_DEVICE); // the learner's choice is reported unchanged
    expect(r.fallback).toBeUndefined();
  });

  it("never applies the on-device size guard to video, however large the prompt", async () => {
    await generateJson("x".repeat(60_000), schema, validate, { video: { url: URL_OK } });
    expect(calls.map((c) => c.mode)).toEqual([InferenceMode.ONLY_IN_CLOUD]);
  });

  it("never tries the on-device model after a cloud failure either", async () => {
    handler = async () => {
      throw new AIError(AIErrorCode.FETCH_ERROR, "Failed to fetch");
    };
    await expect(generateJson("p", schema, validate, { video: { url: URL_OK } })).rejects.toBeInstanceOf(InferenceError);
    expect(calls).toHaveLength(1);
    expect(calls[0].mode).toBe(InferenceMode.ONLY_IN_CLOUD);
  });

  it("text requests are unchanged: no video, no array input", async () => {
    handler = reply("hi", "on_device");
    await generateText("plain");
    expect(calls).toEqual([{ mode: InferenceMode.PREFER_ON_DEVICE, input: "plain" }]);
  });
});

describe("source reporting for video", () => {
  it.each([
    ["in_cloud", "in_cloud"],
    ["on_device", "on_device"],
    [undefined, "unknown"],
  ])("SDK reports %s -> %s (never assumed)", async (sdk, expected) => {
    handler = reply('{"n":1}', sdk);
    expect((await generateJson("p", schema, validate, { video: { url: URL_OK } })).source).toBe(expected);
  });
});

describe("structured output for video", () => {
  it("invalid JSON from the cloud -> invalid-json with raw output kept, and no on-device fallback", async () => {
    handler = reply("not json", "in_cloud");
    const err = await generateJson("p", schema, validate, { video: { url: URL_OK } }).catch((e) => e);
    expect(err).toMatchObject({ kind: "invalid-json", raw: "not json", source: "in_cloud", retryable: true });
    expect(calls).toHaveLength(1);
  });
});

describe("cloud-only guard (last line of defence)", () => {
  const part = youtubeVideoPart(URL_OK);
  it.each([InferenceMode.PREFER_ON_DEVICE, InferenceMode.ONLY_ON_DEVICE, InferenceMode.PREFER_IN_CLOUD])("refuses a video part for %s", (mode) => {
    expect(() => assertVideoCloudOnly([part, "p"], mode)).toThrow(InferenceError);
  });
  it("allows ONLY_IN_CLOUD, and text input in any mode", () => {
    expect(() => assertVideoCloudOnly([part, "p"], InferenceMode.ONLY_IN_CLOUD)).not.toThrow();
    expect(() => assertVideoCloudOnly("p", InferenceMode.PREFER_ON_DEVICE)).not.toThrow();
    expect(() => assertVideoCloudOnly(["a", "b"], InferenceMode.ONLY_ON_DEVICE)).not.toThrow();
  });
});

describe("error mapping for video requests (heuristic: real private/deleted-video errors not yet observed)", () => {
  const fetchErr = (msg: string) => new AIError(AIErrorCode.FETCH_ERROR, msg);

  it.each([
    ["HTTP 400", "Error fetching from https://x: [400 Bad Request] Request contains an invalid argument."],
    ["HTTP 404", "Error fetching from https://x: [404 Not Found] video not found"],
  ])("%s -> video-unavailable (not a retryable 'network' error), keeping the API's message", (_n, msg) => {
    const e = toInferenceError(fetchErr(msg), undefined, "video");
    expect(e.kind).toBe("video-unavailable");
    expect(e.retryable).toBe(false);
    expect(e.message).toContain(msg); // the SDK adds its own "AI: … (AI/fetch-error)" wrapper; the API text is intact
    expect(e.hint).toMatch(/public or unlisted/);
  });

  it("the same HTTP 400 on a text request keeps its existing classification", () => {
    expect(toInferenceError(fetchErr("[400 Bad Request] something")).kind).toBe("network");
  });

  it("a 403 stays an App Check kind but its hint names both possible causes", () => {
    const e = toInferenceError(fetchErr("[403 Forbidden] PERMISSION_DENIED"), undefined, "video");
    expect(e.kind).toBe("app-check");
    expect(e.hint).toMatch(/App Check/);
    expect(e.hint).toMatch(/isn't accessible/);
  });

  it.each([
    ["quota", "[429 Too Many Requests] RESOURCE_EXHAUSTED quota", "quota"],
    ["config", "[400] API key not valid. Please pass a valid API key.", "config"],
    ["network", "Failed to fetch", "network"],
  ])("%s errors keep their own kind on video requests", (_n, msg, kind) => {
    expect(toInferenceError(fetchErr(msg), undefined, "video").kind).toBe(kind);
  });

  it("safety blocks keep their own kind on video requests", () => {
    const blocked = new AIError(AIErrorCode.RESPONSE_ERROR, "Response was blocked due to SAFETY");
    expect(toInferenceError(blocked, undefined, "video").kind).toBe("blocked");
  });

  it("unknown errors that mention the video are video-unavailable; other unknown errors stay unknown", () => {
    expect(toInferenceError(new Error("The video is private"), undefined, "video").kind).toBe("video-unavailable");
    expect(toInferenceError(new Error("something odd"), undefined, "video").kind).toBe("unknown");
  });

  it("errors from a failed video request through the service carry the video context", async () => {
    handler = async () => {
      throw fetchErr("[400 Bad Request] invalid argument");
    };
    const err = await generateJson("p", schema, validate, { video: { url: URL_OK } }).catch((e) => e);
    expect(err).toMatchObject({ kind: "video-unavailable", context: "video" });
  });
});
