const getToken = vi.fn();
vi.mock("firebase/app-check", () => ({ getToken: (...a: unknown[]) => getToken(...a) }));
vi.mock("../src/firebase/config", () => ({ getAppCheckInstance: () => ({ fake: "appcheck" }) }));

import { checkAppCheckToken } from "../src/firebase/appCheckCheck";

const jwt = (payload: object) => `h.${btoa(JSON.stringify(payload)).replace(/\+/g, "-").replace(/\//g, "_")}.s`;

beforeEach(() => {
  getToken.mockReset();
});

describe("checkAppCheckToken", () => {
  it("reports a token without ever returning its value, and decodes its expiry", async () => {
    const token = jwt({ exp: 2_000_000_000 });
    getToken.mockResolvedValue({ token });
    const r = await checkAppCheckToken();
    expect(getToken).toHaveBeenCalledWith({ fake: "appcheck" }, true);
    expect(r).toMatchObject({ ok: true, tokenLength: token.length, expiresAt: new Date(2_000_000_000 * 1000).toISOString() });
    expect(JSON.stringify(r)).not.toContain(token);
  });

  it("still succeeds if the token isn't a decodable JWT", async () => {
    getToken.mockResolvedValue({ token: "opaque-token" });
    expect(await checkAppCheckToken()).toEqual({ ok: true, provider: expect.any(String), tokenLength: 12, expiresAt: undefined });
  });

  it("reports thrown errors and result.error as failures", async () => {
    getToken.mockRejectedValue(new Error("appCheck/fetch-status-error 403"));
    expect(await checkAppCheckToken()).toMatchObject({ ok: false, error: expect.stringContaining("403") });
    getToken.mockResolvedValue({ token: "dummy", error: new Error("reCAPTCHA error") });
    expect(await checkAppCheckToken()).toMatchObject({ ok: false, error: expect.stringContaining("reCAPTCHA error") });
  });
});
