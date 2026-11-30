/** Pure YouTube URL handling. Only the video id is trusted; the URL sent onward is rebuilt from it. */

export type YouTubeProblem = "empty" | "not-a-url" | "not-youtube" | "no-video" | "bad-id";

export interface YouTubeVideo {
  videoId: string;
  /** Always https://www.youtube.com/watch?v=<id>; tracking, playlist and timestamp parameters are dropped. */
  url: string;
}

export type YouTubeParseResult =
  | { ok: true; video: YouTubeVideo }
  | { ok: false; problem: YouTubeProblem; message: string };

const HOSTS = new Set(["youtube.com", "www.youtube.com", "m.youtube.com", "youtu.be"]);
const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
/** Path prefixes that carry the video id as the next segment. */
const ID_PREFIXES = new Set(["shorts", "live", "embed", "v"]);

const MESSAGES: Record<YouTubeProblem, string> = {
  empty: "Paste a YouTube video link.",
  "not-a-url": "That doesn't look like a link.",
  "not-youtube": "That isn't a YouTube link. Use a link like https://www.youtube.com/watch?v=… or https://youtu.be/…",
  "no-video": "That YouTube link doesn't point to a single video. Playlists, channels and search pages aren't supported.",
  "bad-id": "The video ID in that link looks invalid.",
};

const fail = (problem: YouTubeProblem): YouTubeParseResult => ({ ok: false, problem, message: MESSAGES[problem] });

export function parseYouTubeUrl(input: string): YouTubeParseResult {
  const raw = input.trim();
  if (!raw) return fail("empty");

  // Allow a missing scheme ("youtu.be/…", "www.youtube.com/…"); any other scheme is rejected below.
  const hasScheme = /^[a-z][a-z0-9+.-]*:/i.test(raw) && !/^[a-z0-9.-]+:\d+(\/|$)/i.test(raw);
  let url: URL;
  try {
    url = new URL(hasScheme ? raw : `https://${raw}`);
  } catch {
    return fail("not-a-url");
  }

  if (url.protocol !== "https:" && url.protocol !== "http:") return fail("not-youtube");
  if (url.username || url.password || url.port) return fail("not-youtube");
  const host = url.hostname.toLowerCase();
  if (!HOSTS.has(host)) return fail(raw.includes(".") || hasScheme ? "not-youtube" : "not-a-url");

  const segments = url.pathname.split("/").filter(Boolean);
  let id: string | null | undefined;
  if (host === "youtu.be") {
    id = segments[0];
  } else if (segments[0] === "watch") {
    id = url.searchParams.get("v");
  } else if (segments.length >= 2 && ID_PREFIXES.has(segments[0])) {
    id = segments[1];
  } else {
    return fail("no-video");
  }

  if (!id) return fail("no-video");
  if (!VIDEO_ID.test(id)) return fail("bad-id");
  return { ok: true, video: { videoId: id, url: `https://www.youtube.com/watch?v=${id}` } };
}
