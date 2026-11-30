import { AIError, AIErrorCode } from "firebase/ai";
import { formatInferenceError, InferenceError, toInferenceError } from "../../src/services/inference/errors";

const ai = (code: (typeof AIErrorCode)[keyof typeof AIErrorCode], msg: string) => new AIError(code, msg);

describe("toInferenceError", () => {
  it.each([
    [ai(AIErrorCode.NO_API_KEY, "x"), "config", false],
    [new Error("Firebase config incomplete. Missing in .env.local: A"), "config", false],
    [ai(AIErrorCode.FETCH_ERROR, "API key not valid. Please pass a valid API key."), "config", false],
    [ai(AIErrorCode.API_NOT_ENABLED, "Firebase AI Logic API has not been used"), "api-not-enabled", false],
    // Messages taken from @firebase/ai 3.1.0 source for ONLY_ON_DEVICE.
    [ai(AIErrorCode.API_NOT_ENABLED, "Local LanguageModel API not available in this environment."), "prompt-api-unavailable", false],
    [ai(AIErrorCode.UNSUPPORTED, "Inference mode is ONLY_ON_DEVICE, but an on-device model is not available."), "prompt-api-unavailable", false],
    [ai(AIErrorCode.FETCH_ERROR, "Error fetching: [403 ] App Check token invalid"), "app-check", false],
    [ai(AIErrorCode.FETCH_ERROR, "[429] RESOURCE_EXHAUSTED quota"), "quota", true],
    [ai(AIErrorCode.FETCH_ERROR, "Failed to fetch"), "network", true],
    [ai(AIErrorCode.RESPONSE_ERROR, "Response was blocked due to SAFETY"), "blocked", false],
    [ai(AIErrorCode.UNSUPPORTED, "Cannot set both responseSchema and responseJsonSchema"), "unsupported", false],
    [new Error("boom"), "unknown", false],
    ["a string", "unknown", false],
  ] as const)("%s -> %s", (err, kind, retryable) => {
    const e = toInferenceError(err);
    expect(e.kind).toBe(kind);
    expect(e.retryable).toBe(retryable);
  });

  it("keeps the original error as cause and the source", () => {
    const original = new Error("boom");
    const e = toInferenceError(original, "in_cloud");
    expect(e.cause).toBe(original);
    expect(e.source).toBe("in_cloud");
  });

  it("returns an existing InferenceError unchanged", () => {
    const e = new InferenceError("quota", "q");
    expect(toInferenceError(e)).toBe(e);
  });

  it("formats kind, retryability and hint", () => {
    const text = formatInferenceError(new Error("403 PERMISSION_DENIED"));
    expect(text).toContain("[app-check]");
    expect(text).toContain("Hint:");
  });
});
