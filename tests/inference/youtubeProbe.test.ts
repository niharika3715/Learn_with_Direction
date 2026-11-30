import { AIError, AIErrorCode, InferenceMode } from "firebase/ai";

const modesRequested: string[] = [];
const generateContent = vi.fn();
vi.mock("../../src/services/inference/modelCache", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/services/inference/modelCache")>()),
  getModel: (config: { mode: string }) => {
    modesRequested.push(config.mode);
    return { generateContent };
  },
}));

import {
  assertYouTubeUrl,
  buildYouTubeProbeRequest,
  describeProbeError,
  ProbeInputError,
  runYouTubeProbe,
  YOUTUBE_PROBE_DEFAULT_PROMPT,
  YOUTUBE_PROBE_MIME_TYPE,
} from "../../src/services/inference/youtubeProbe";

const URL_OK = "https://www.youtube.com/watch?v=9hE5-98ZeCg";

beforeEach(() => {
  modesRequested.length = 0;
  generateContent.mockReset();
});

describe("request construction", () => {
  it("builds [fileData part, prompt] with the URL as fileUri, video first", () => {
    const r = buildYouTubeProbeRequest(URL_OK, "Summarize.");
    expect(r.parts).toEqual([
      { type: "fileData", fileData: { mimeType: "video/mp4", fileUri: URL_OK } },
      "Summarize.",
    ]);
    expect(r.model).toBe("gemini-3.5-flash-lite");
    expect(r.mode).toBe(InferenceMode.ONLY_IN_CLOUD);
  });

  it("uses the default prompt and MIME type, and allows a MIME type override for diagnostics", () => {
    const d = buildYouTubeProbeRequest(URL_OK);
    expect(d.parts[1]).toBe(YOUTUBE_PROBE_DEFAULT_PROMPT);
    expect(d.parts[0].fileData.mimeType).toBe(YOUTUBE_PROBE_MIME_TYPE);
    expect(buildYouTubeProbeRequest(URL_OK, "p", "video/*").parts[0].fileData.mimeType).toBe("video/*");
  });

  it("passes the URL through unchanged (no normalisation, so URL forms can be compared)", () => {
    const u = "https://youtu.be/9hE5-98ZeCg?t=42";
    expect(buildYouTubeProbeRequest(u).parts[0].fileData.fileUri).toBe(u);
  });
});

describe("URL guard (nothing reaches the SDK for a bad URL)", () => {
  it.each([
    "https://www.youtube.com/watch?v=9hE5-98ZeCg",
    "https://youtube.com/watch?v=9hE5-98ZeCg",
    "https://m.youtube.com/watch?v=9hE5-98ZeCg",
    "https://youtu.be/9hE5-98ZeCg",
    "  https://www.youtube.com/shorts/9hE5-98ZeCg  ",
  ])("accepts %s", (u) => expect(assertYouTubeUrl(u)).toBe(u.trim()));

  it.each([
    ["empty", ""],
    ["not a URL", "watch my video"],
    ["http", "http://www.youtube.com/watch?v=9hE5-98ZeCg"],
    ["lookalike suffix", "https://youtube.com.evil.example/watch?v=9hE5-98ZeCg"],
    ["lookalike prefix", "https://notyoutube.com/watch?v=9hE5-98ZeCg"],
    ["credentials trick", "https://youtube.com@evil.example/watch?v=9hE5-98ZeCg"],
    ["other site", "https://vimeo.com/123456"],
    ["file URL", "file:///etc/passwd"],
    ["javascript URL", "javascript:alert(1)"],
    ["gs:// URL", "gs://bucket/video.mp4"],
  ])("rejects %s", async (_n, u) => {
    expect(() => assertYouTubeUrl(u)).toThrow(ProbeInputError);
    await expect(runYouTubeProbe({ url: u })).rejects.toBeInstanceOf(ProbeInputError);
    expect(generateContent).not.toHaveBeenCalled();
    expect(modesRequested).toEqual([]);
  });
});

describe("cloud-only enforcement", () => {
  const ok = (extra = {}) => ({
    response: { text: () => "a summary", inferenceSource: "in_cloud", candidates: [{ finishReason: "STOP" }], promptFeedback: undefined, usageMetadata: { totalTokenCount: 1 }, ...extra },
  });

  it("only ever asks for an ONLY_IN_CLOUD model and calls generateContent once with the parts array", async () => {
    generateContent.mockResolvedValue(ok());
    const result = await runYouTubeProbe({ url: URL_OK, prompt: "Summarize." });
    expect(modesRequested).toEqual([InferenceMode.ONLY_IN_CLOUD]);
    expect(generateContent).toHaveBeenCalledTimes(1);
    expect(generateContent).toHaveBeenCalledWith(result.request.parts);
  });

  it("cannot be switched to another mode, even by a caller that bypasses the types", async () => {
    generateContent.mockResolvedValue(ok());
    await runYouTubeProbe({ url: URL_OK, mode: InferenceMode.PREFER_ON_DEVICE, mimeType: "video/mp4" } as never);
    await runYouTubeProbe({ url: URL_OK, mode: InferenceMode.ONLY_ON_DEVICE } as never);
    expect(modesRequested).toEqual([InferenceMode.ONLY_IN_CLOUD, InferenceMode.ONLY_IN_CLOUD]);
  });

  it("does not retry or fall back when the cloud call fails", async () => {
    generateContent.mockRejectedValue(new Error("boom"));
    await expect(runYouTubeProbe({ url: URL_OK })).rejects.toThrow("boom");
    expect(generateContent).toHaveBeenCalledTimes(1);
    expect(modesRequested).toEqual([InferenceMode.ONLY_IN_CLOUD]);
  });
});

describe("results are reported as received", () => {
  it("returns the SDK's inferenceSource untouched, including undefined", async () => {
    generateContent.mockResolvedValue({ response: { text: () => "t", inferenceSource: undefined, candidates: [], usageMetadata: undefined } });
    expect((await runYouTubeProbe({ url: URL_OK })).inferenceSource).toBeUndefined();
    generateContent.mockResolvedValue({ response: { text: () => "t", inferenceSource: "in_cloud", candidates: [] } });
    expect((await runYouTubeProbe({ url: URL_OK })).inferenceSource).toBe("in_cloud");
  });

  it("returns the text and raw fields exactly, and records an unreadable text instead of throwing", async () => {
    const candidates = [{ content: { parts: [{ text: "x" }] }, finishReason: "STOP" }];
    const usageMetadata = { promptTokenCount: 10 };
    generateContent.mockResolvedValue({ response: { text: () => "hello", inferenceSource: "in_cloud", candidates, usageMetadata } });
    const r = await runYouTubeProbe({ url: URL_OK });
    expect(r.text).toBe("hello");
    expect(r.raw).toEqual({ candidates, promptFeedback: undefined, usageMetadata });

    generateContent.mockResolvedValue({
      response: {
        text: () => {
          throw new Error("Response was blocked due to SAFETY");
        },
        inferenceSource: "in_cloud",
        promptFeedback: { blockReason: "SAFETY" },
      },
    });
    const blocked = await runYouTubeProbe({ url: URL_OK });
    expect(blocked.text).toBeNull();
    expect(blocked.textError).toContain("blocked due to SAFETY");
    expect(blocked.raw.promptFeedback).toEqual({ blockReason: "SAFETY" });
  });

  it("lets API errors propagate unmodified, and describes every useful field", async () => {
    const err = new AIError(AIErrorCode.FETCH_ERROR, "Error fetching from the API: [400 Bad Request] Video unavailable", {
      status: 400,
      statusText: "Bad Request",
      errorDetails: [{ "@type": "type.googleapis.com/google.rpc.ErrorInfo", reason: "EXAMPLE" } as never],
    });
    generateContent.mockRejectedValue(err);
    await expect(runYouTubeProbe({ url: URL_OK })).rejects.toBe(err);

    const shown = JSON.parse(describeProbeError(err));
    expect(shown).toMatchObject({ name: "FirebaseError", code: "fetch-error", message: expect.stringContaining("Video unavailable") });
    expect(shown.customErrorData).toMatchObject({ status: 400, statusText: "Bad Request" });
  });

  it("describes non-Error throws and plain errors", () => {
    expect(JSON.parse(describeProbeError("weird"))).toEqual({ thrown: "weird" });
    expect(JSON.parse(describeProbeError(new Error("x"))).message).toBe("x");
  });
});
