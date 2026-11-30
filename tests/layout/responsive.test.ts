// @vitest-environment node
// Real-browser responsive check: drives every screen at several viewport widths in headless Chrome
// and fails on any horizontal overflow. jsdom cannot do this (it has no layout engine).
// Skipped (and reported as skipped) when no Chrome binary is found; set CHROME_PATH to point at one.
import { createServer, type ViteDevServer } from "vite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { chromePath, launchChrome, type Browser } from "./cdp";

const WIDTHS = [320, 360, 390, 768, 1280];
const SCREENS = ["landing", "invalid-url", "blocked-mode", "video-overview", "video-question", "video-feedback", "video-summary", "text-landing", "text-overview", "text-question", "text-feedback", "text-summary"] as const;

let server: ViteDevServer;
let baseUrl: string;

beforeAll(async () => {
  if (!chromePath) return;
  server = await createServer({ configFile: "vite.config.ts", server: { port: 0, host: "127.0.0.1" }, logLevel: "silent" });
  await server.listen();
  baseUrl = server.resolvedUrls!.local[0];
});
afterAll(async () => {
  await server?.close();
});

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function waitFor(b: Browser, js: string, label: string) {
  for (let i = 0; i < 100; i++) {
    if (await b.evaluate<boolean>(`Boolean(${js})`).catch(() => false)) return;
    await sleep(100);
  }
  throw new Error(`Timed out waiting for ${label}`);
}

const hasText = (text: string) => `document.body.innerText.includes(${JSON.stringify(text)})`;

const click = (b: Browser, name: string) =>
  b.evaluate(`(() => {
    const el = [...document.querySelectorAll('button')].find((x) => x.textContent.trim() === ${JSON.stringify(name)});
    if (!el) throw new Error('No button: ${name}');
    el.click();
  })()`);

// React-controlled inputs need the native setter plus an input event.
const fill = (b: Browser, selector: string, value: string) =>
  b.evaluate(`(() => {
    const el = document.querySelector(${JSON.stringify(selector)});
    const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, ${JSON.stringify(value)});
    el.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);

async function measure(b: Browser, screen: string) {
  const m = await b.evaluate<{ width: number; scrollWidth: number; offenders: string[] }>(`(() => {
    const width = document.documentElement.clientWidth;
    const offenders = [...document.querySelectorAll('body *')]
      .filter((e) => e.getBoundingClientRect().right > width + 1)
      .slice(0, 8)
      .map((e) => e.tagName.toLowerCase() + '.' + String(e.className).slice(0, 50) + ' right=' + Math.round(e.getBoundingClientRect().right));
    return { width, scrollWidth: document.documentElement.scrollWidth, offenders };
  })()`);
  return { screen, ...m };
}

const VIDEO_URL = "https://www.youtube.com/watch?v=9hE5-98ZeCg&list=PL" + "x".repeat(200) + "&t=42s";

async function answerAndContinue(b: Browser, results: Awaited<ReturnType<typeof measure>>[], prefix: string) {
  await click(b, "Start answering");
  await waitFor(b, hasText("Question 1 of"), `${prefix} question`);
  await fill(b, "#answer", "Unbroken".repeat(40) + " and then some words after the long token.");
  results.push(await measure(b, `${prefix}-question`));

  await click(b, "Submit answer");
  await waitFor(b, hasText("Model answer"), `${prefix} feedback`);
  results.push(await measure(b, `${prefix}-feedback`));

  await click(b, "Next question");
  await waitFor(b, hasText("Question 2 of"), `${prefix} second question`);
  await fill(b, "#answer", "Second answer.");
  await click(b, "Submit answer");
  await waitFor(b, hasText("See summary"), `${prefix} second feedback`);
  await click(b, "See summary");
  await waitFor(b, hasText("Concept mastery"), `${prefix} summary`);
  results.push(await measure(b, `${prefix}-summary`));
}

describe.skipIf(!chromePath)("responsive layout (real Chrome, scripted-model fixture)", () => {
  it.each(WIDTHS)("has no horizontal overflow at %ipx on any screen", async (width) => {
    const b = await launchChrome();
    try {
      await b.send("Emulation.setDeviceMetricsOverride", { width, height: 900, deviceScaleFactor: 1, mobile: width <= 480 });
      await b.send("Page.navigate", { url: `${baseUrl}tests/layout/fixture.html` });

      // YouTube (primary input)
      await waitFor(b, hasText("YouTube link"), "landing");
      const results = [await measure(b, "landing")];

      await fill(b, "#video-url", "https://example.com/" + "a".repeat(250));
      await waitFor(b, hasText("isn't a YouTube link"), "invalid URL message");
      results.push(await measure(b, "invalid-url"));

      await fill(b, "#video-url", VIDEO_URL);
      await waitFor(b, hasText("Link recognised"), "valid URL");
      await b.evaluate(`document.querySelector('input[value=only_on_device]').click()`);
      await waitFor(b, hasText("Video analysis needs the cloud"), "blocked mode box");
      results.push(await measure(b, "blocked-mode"));
      await click(b, "Switch to Prefer on-device");
      await waitFor(b, hasText("Cloud processing"), "cloud disclosure");

      await click(b, "Analyse video");
      await waitFor(b, hasText("Key concepts"), "video overview");
      results.push(await measure(b, "video-overview"));
      await answerAndContinue(b, results, "video").catch((e) => {
        throw e;
      });

      // Pasted text (secondary input), fresh page
      await b.send("Page.navigate", { url: `${baseUrl}tests/layout/fixture.html` });
      await waitFor(b, hasText("YouTube link"), "landing again");
      await click(b, "Pasted text");
      await waitFor(b, hasText("Study material"), "text landing");
      results.push(await measure(b, "text-landing"));
      await click(b, "Use sample text");
      await fill(b, "#title", "T".repeat(110));
      await click(b, "Start learning");
      await waitFor(b, hasText("Key concepts"), "text overview");
      results.push(await measure(b, "text-overview"));
      await answerAndContinue(b, results, "text");

      expect(results.map((r) => r.screen)).toEqual([...SCREENS]);
      for (const r of results) {
        expect(r.scrollWidth, `${r.screen} @${width}px scrollWidth; offenders: ${r.offenders.join(" | ")}`).toBeLessThanOrEqual(r.width);
        expect(r.offenders, `${r.screen} @${width}px offenders`).toEqual([]);
      }
    } finally {
      b.close();
    }
  }, 90_000);
});
