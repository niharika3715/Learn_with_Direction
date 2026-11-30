// @vitest-environment node
// Builds the app for production with canary env values and inspects the output in memory.
import { build } from "vite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const CANARY_DEBUG_TOKEN = "CANARY-APPCHECK-DEBUG-TOKEN-0000";
const SITE_KEY = "CANARY-RECAPTCHA-SITE-KEY";

let code = "";
const saved: Record<string, string | undefined> = {};
const set = (k: string, v: string) => {
  saved[k] = process.env[k];
  process.env[k] = v;
};

beforeAll(async () => {
  set("NODE_ENV", "production");
  set("VITE_APPCHECK_DEBUG_TOKEN", CANARY_DEBUG_TOKEN);
  set("VITE_FIREBASE_API_KEY", "canary-api-key");
  set("VITE_FIREBASE_PROJECT_ID", "canary-project");
  set("VITE_FIREBASE_APP_ID", "canary-app");
  set("VITE_RECAPTCHA_ENTERPRISE_SITE_KEY", SITE_KEY);
  const out = (await build({
    configFile: "vite.config.ts",
    mode: "production",
    logLevel: "silent",
    build: { write: false },
  })) as { output: { type: string; code?: string }[] } | { output: { type: string; code?: string }[] }[];
  const outputs = Array.isArray(out) ? out.flatMap((o) => o.output) : out.output;
  code = outputs.map((o) => (o.type === "chunk" ? o.code : "")).join("\n");
}, 60_000);

afterAll(() => {
  for (const [k, v] of Object.entries(saved)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
});

describe("production bundle hygiene", () => {
  it("never contains the App Check debug token, even when it is set in the build environment", () => {
    expect(code.length).toBeGreaterThan(10_000);
    expect(code).not.toContain(CANARY_DEBUG_TOKEN);
  });

  it("does not ship the development-only App Check debug branch", () => {
    expect(code).not.toContain("App Check debug mode is not active");
  });

  it("does not ship the diagnostics page or the YouTube probe", () => {
    expect(code).not.toContain("YouTube probe (cloud only)");
    expect(code).not.toContain("Hybrid inference spike");
  });

  it("uses the reCAPTCHA Enterprise site key in production (the key is public by design)", () => {
    expect(code).toContain(SITE_KEY);
  });
});
