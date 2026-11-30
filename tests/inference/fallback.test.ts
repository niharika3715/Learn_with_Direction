import { AIError, AIErrorCode, InferenceMode } from "firebase/ai";
import type { JsonSchema } from "../../src/types/inference";

type Handler = (prompt: string) => Promise<{ response: { text: () => string; inferenceSource?: string } }>;
const handlers: Partial<Record<string, Handler>> = {};
const modes: string[] = [];
const generateContentArgs: unknown[][] = [];

vi.mock("../../src/services/inference/modelCache", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/services/inference/modelCache")>()),
  getModel: (config: { mode: string }) => ({
    generateContent: (...args: unknown[]) => {
      modes.push(config.mode);
      generateContentArgs.push(args);
      return handlers[config.mode]!(args[0] as string);
    },
  }),
}));

import { InferenceError } from "../../src/services/inference/errors";
import { generateJson, generateText } from "../../src/services/inference/hybridInference";

const ok = (text: string, source?: string): Handler => async () => ({ response: { text: () => text, inferenceSource: source } });
const fail = (err: unknown): Handler => async () => {
  throw err;
};
const quota = () => Object.assign(new Error("The prompt is larger than the context window"), { name: "QuotaExceededError" });

const schema: JsonSchema = { type: "object", properties: { n: { type: "number" } }, required: ["n"] };
const validate = (v: unknown) => {
  if (typeof (v as { n?: unknown })?.n !== "number") throw new Error("n must be a number");
  return v as { n: number };
};

const PREFER = InferenceMode.PREFER_ON_DEVICE;
const CLOUD = InferenceMode.ONLY_IN_CLOUD;

beforeEach(() => {
  for (const k of Object.keys(handlers)) delete handlers[k];
  modes.length = 0;
  generateContentArgs.length = 0;
});

describe("single-turn requests", () => {
  it("sends exactly one prompt string and nothing else to the SDK", async () => {
    handlers[PREFER] = ok("hi", "on_device");
    await generateText("only this prompt");
    expect(generateContentArgs).toEqual([["only this prompt"]]);
  });
});

describe("no fallback needed", () => {
  it("on-device success makes one on-device call and reports no fallback", async () => {
    handlers[PREFER] = ok("local", "on_device");
    const r = await generateText("p");
    expect(modes).toEqual([PREFER]);
    expect(r).toMatchObject({ text: "local", source: "on_device", requestedMode: PREFER });
    expect(r.fallback).toBeUndefined();
  });

  it("SDK-internal fallback (model not ready) is reported only as source, not as our fallback", async () => {
    handlers[PREFER] = ok("cloud answer", "in_cloud");
    const r = await generateText("p");
    expect(modes).toEqual([PREFER]);
    expect(r.source).toBe("in_cloud");
    expect(r.fallback).toBeUndefined();
  });
});

describe("runtime on-device failure -> cloud", () => {
  it("retries once on the cloud after QuotaExceededError and says why", async () => {
    handlers[PREFER] = fail(quota());
    handlers[CLOUD] = ok("cloud text", "in_cloud");
    const r = await generateText("p");
    expect(modes).toEqual([PREFER, CLOUD]);
    expect(r).toMatchObject({ text: "cloud text", source: "in_cloud", requestedMode: PREFER });
    expect(r.fallback).toEqual({ from: "on_device", reason: "the request was too large for the on-device model" });
  });

  it("falls back on any other raw on-device exception", async () => {
    handlers[PREFER] = fail(Object.assign(new Error("session destroyed"), { name: "InvalidStateError" }));
    handlers[CLOUD] = ok("cloud", "in_cloud");
    const r = await generateText("p");
    expect(r.fallback?.reason).toBe("the on-device model failed (InvalidStateError)");
  });

  it("reports the cloud's own source, even if unknown, rather than assuming in_cloud", async () => {
    handlers[PREFER] = fail(quota());
    handlers[CLOUD] = ok("cloud", undefined);
    expect((await generateText("p")).source).toBe("unknown");
  });

  it("surfaces the cloud error if the fallback also fails", async () => {
    handlers[PREFER] = fail(quota());
    handlers[CLOUD] = fail(new AIError(AIErrorCode.FETCH_ERROR, "Failed to fetch"));
    const err = await generateText("p").catch((e) => e);
    expect(err).toBeInstanceOf(InferenceError);
    expect(err.kind).toBe("network");
    expect(modes).toEqual([PREFER, CLOUD]);
  });

  it("does not fall back when cloudFallback is false, and labels the error as on-device", async () => {
    handlers[PREFER] = fail(quota());
    const err = await generateText("p", { cloudFallback: false }).catch((e) => e);
    expect(modes).toEqual([PREFER]);
    expect(err).toMatchObject({ kind: "on-device-error", source: "on_device" });
  });
});

describe("errors that must not trigger a fallback", () => {
  it.each([
    ["a cloud network error", new AIError(AIErrorCode.FETCH_ERROR, "Failed to fetch"), "network"],
    ["an App Check rejection", new AIError(AIErrorCode.FETCH_ERROR, "[403] App Check token invalid"), "app-check"],
    ["missing Firebase config", new Error("Firebase config incomplete. Missing in .env.local: X"), "config"],
  ])("%s is rethrown after a single call", async (_n, error, kind) => {
    handlers[PREFER] = fail(error);
    const err = await generateText("p").catch((e) => e);
    expect(modes).toEqual([PREFER]);
    expect(err.kind).toBe(kind);
  });

  it("ONLY_ON_DEVICE never goes to the cloud", async () => {
    handlers[InferenceMode.ONLY_ON_DEVICE] = fail(quota());
    const err = await generateText("p", { mode: InferenceMode.ONLY_ON_DEVICE }).catch((e) => e);
    expect(modes).toEqual([InferenceMode.ONLY_ON_DEVICE]);
    expect(err.kind).toBe("on-device-error");
  });

  it("ONLY_IN_CLOUD never tries on-device, and its failures are not on-device errors", async () => {
    handlers[CLOUD] = fail(new Error("weird"));
    const err = await generateText("p", { mode: CLOUD }).catch((e) => e);
    expect(modes).toEqual([CLOUD]);
    expect(err.kind).toBe("unknown");
  });
});

describe("prompt size guard", () => {
  it("skips on-device when the estimated prompt cannot fit the 9,216-token window", async () => {
    handlers[CLOUD] = ok("cloud", "in_cloud");
    const r = await generateText("x".repeat(30_000));
    expect(modes).toEqual([CLOUD]);
    expect(r.fallback?.reason).toMatch(/too large for the on-device model \(about \d+ tokens estimated\)/);
  });

  it("counts the system prompt, schema and reply reserve, not only the prompt", async () => {
    handlers[CLOUD] = ok('{"n":1}', "in_cloud");
    await generateJson("p", schema, validate, { systemPrompt: "s".repeat(22_000) });
    expect(modes).toEqual([CLOUD]);
    modes.length = 0;
    handlers[PREFER] = ok('{"n":1}', "on_device");
    await generateText("x".repeat(6_000), { expectedOutputTokens: 6_000 });
    expect(modes).toEqual([CLOUD]);
  });

  it("keeps a normal-sized prompt on-device", async () => {
    handlers[PREFER] = ok("ok", "on_device");
    await generateText("x".repeat(3_000));
    expect(modes).toEqual([PREFER]);
  });

  it("does not apply when fallback is disabled", async () => {
    handlers[PREFER] = ok("ok", "on_device");
    await generateText("x".repeat(30_000), { cloudFallback: false });
    expect(modes).toEqual([PREFER]);
  });
});

describe("structured output fallback", () => {
  it("retries on the cloud when the on-device JSON is invalid, keeping the cloud's valid result", async () => {
    handlers[PREFER] = ok("not json", "on_device");
    handlers[CLOUD] = ok('{"n": 7}', "in_cloud");
    const r = await generateJson("p", schema, validate);
    expect(modes).toEqual([PREFER, CLOUD]);
    expect(r).toMatchObject({ data: { n: 7 }, raw: '{"n": 7}', source: "in_cloud" });
    expect(r.fallback?.reason).toBe("the on-device reply was not in the requested format");
  });

  it("retries on the cloud when on-device JSON fails validation", async () => {
    handlers[PREFER] = ok('{"n": "x"}', "on_device");
    handlers[CLOUD] = ok('{"n": 2}', "in_cloud");
    expect((await generateJson("p", schema, validate)).data).toEqual({ n: 2 });
  });

  it("throws invalid-json with the cloud's raw output when the cloud is invalid too", async () => {
    handlers[PREFER] = ok("bad", "on_device");
    handlers[CLOUD] = ok("also bad", "in_cloud");
    const err = await generateJson("p", schema, validate).catch((e) => e);
    expect(err).toMatchObject({ kind: "invalid-json", raw: "also bad", source: "in_cloud" });
    expect(modes).toEqual([PREFER, CLOUD]);
  });

  it("does not fall back when the invalid JSON already came from the cloud", async () => {
    handlers[PREFER] = ok("bad", "in_cloud");
    const err = await generateJson("p", schema, validate).catch((e) => e);
    expect(err.kind).toBe("invalid-json");
    expect(modes).toEqual([PREFER]);
  });

  it("does not fall back when disabled", async () => {
    handlers[PREFER] = ok("bad", "on_device");
    const err = await generateJson("p", schema, validate, { cloudFallback: false }).catch((e) => e);
    expect(err).toMatchObject({ kind: "invalid-json", source: "on_device" });
    expect(modes).toEqual([PREFER]);
  });

  it("falls back on a runtime failure for JSON requests too", async () => {
    handlers[PREFER] = fail(quota());
    handlers[CLOUD] = ok('{"n": 3}', "in_cloud");
    const r = await generateJson("p", schema, validate);
    expect(r.data).toEqual({ n: 3 });
    expect(r.fallback?.reason).toMatch(/too large/);
  });
});
