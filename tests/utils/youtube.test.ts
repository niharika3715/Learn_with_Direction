import { parseYouTubeUrl } from "../../src/utils/youtube";

const ID = "9hE5-98ZeCg";
const CANON = `https://www.youtube.com/watch?v=${ID}`;

describe("parseYouTubeUrl: accepted forms are normalised to one canonical URL", () => {
  it.each([
    [`https://www.youtube.com/watch?v=${ID}`],
    [`https://youtube.com/watch?v=${ID}`],
    [`https://m.youtube.com/watch?v=${ID}`],
    [`http://www.youtube.com/watch?v=${ID}`],
    [`https://youtu.be/${ID}`],
    [`https://www.youtube.com/shorts/${ID}`],
    [`https://www.youtube.com/live/${ID}`],
    [`https://www.youtube.com/embed/${ID}`],
    [`https://www.youtube.com/v/${ID}`],
    [`  https://www.youtube.com/watch?v=${ID}  `],
    [`www.youtube.com/watch?v=${ID}`],
    [`youtube.com/watch?v=${ID}`],
    [`youtu.be/${ID}`],
    [`https://WWW.YOUTUBE.COM/watch?v=${ID}`],
  ])("%s", (input) => {
    const r = parseYouTubeUrl(input);
    expect(r).toEqual({ ok: true, video: { videoId: ID, url: CANON } });
  });

  it("drops tracking, playlist and timestamp parameters and fragments", () => {
    for (const input of [
      `https://www.youtube.com/watch?v=${ID}&list=PLabc&index=3&t=42s&utm_source=x#frag`,
      `https://youtu.be/${ID}?si=trackingid&t=10`,
      `https://www.youtube.com/watch?feature=share&v=${ID}`,
    ]) {
      expect(parseYouTubeUrl(input)).toMatchObject({ ok: true, video: { url: CANON } });
    }
  });

  it("only ever returns a URL rebuilt from the 11-character id (nothing from the input survives except the id)", () => {
    const r = parseYouTubeUrl(`https://youtu.be/${ID}?redirect=https://evil.example`);
    expect(r.ok && r.video.url).toBe(CANON);
  });
});

describe("parseYouTubeUrl: rejected inputs", () => {
  it.each([
    ["empty", "", "empty"],
    ["whitespace", "   ", "empty"],
    ["plain words", "how vaccines work", "not-a-url"],
    ["other site", "https://vimeo.com/123456789", "not-youtube"],
    ["lookalike suffix", `https://youtube.com.evil.example/watch?v=${ID}`, "not-youtube"],
    ["lookalike prefix", `https://notyoutube.com/watch?v=${ID}`, "not-youtube"],
    ["credentials trick", `https://youtube.com@evil.example/watch?v=${ID}`, "not-youtube"],
    ["credentials on real host", `https://user:pw@www.youtube.com/watch?v=${ID}`, "not-youtube"],
    ["custom port", `https://www.youtube.com:8443/watch?v=${ID}`, "not-youtube"],
    ["javascript URL", "javascript:alert(1)", "not-youtube"],
    ["file URL", "file:///etc/passwd", "not-youtube"],
    ["data URL", "data:text/html,<script>alert(1)</script>", "not-youtube"],
    ["gs URL", "gs://bucket/video.mp4", "not-youtube"],
    ["ftp URL", `ftp://www.youtube.com/watch?v=${ID}`, "not-youtube"],
    ["playlist page", "https://www.youtube.com/playlist?list=PLabcdefghijk", "no-video"],
    ["channel", "https://www.youtube.com/@somechannel", "no-video"],
    ["channel id path", "https://www.youtube.com/channel/UCabcdefghijk", "no-video"],
    ["home page", "https://www.youtube.com/", "no-video"],
    ["search page", "https://www.youtube.com/results?search_query=vaccines", "no-video"],
    ["watch without v", "https://www.youtube.com/watch", "no-video"],
    ["youtu.be without id", "https://youtu.be/", "no-video"],
    ["shorts without id", "https://www.youtube.com/shorts/", "no-video"],
    ["id too short", "https://www.youtube.com/watch?v=abc123", "bad-id"],
    ["id too long", `https://www.youtube.com/watch?v=${ID}extra`, "bad-id"],
    ["id with bad characters", "https://www.youtube.com/watch?v=9hE5-98Ze<>", "bad-id"],
  ])("%s", (_name, input, problem) => {
    const r = parseYouTubeUrl(input);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.problem).toBe(problem);
      expect(r.message.length).toBeGreaterThan(10);
    }
  });

  it("never throws on odd input", () => {
    for (const input of ["http://", "https://", "://", "https://[::1", "\u0000", "a".repeat(5000), "https://www.youtube.com/watch?v=%E0%A4%A"]) {
      expect(() => parseYouTubeUrl(input)).not.toThrow();
      expect(parseYouTubeUrl(input).ok).toBe(false);
    }
  });
});
