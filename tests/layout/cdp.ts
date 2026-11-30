// Minimal Chrome DevTools Protocol client (no dependencies) for real-browser layout checks.
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const CANDIDATES = [
  process.env.CHROME_PATH,
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
].filter((p): p is string => !!p);

export const chromePath = CANDIDATES.find((p) => existsSync(p));

export interface Browser {
  send(method: string, params?: object): Promise<{ result?: any; error?: { message: string } }>;
  evaluate<T = unknown>(expression: string): Promise<T>;
  close(): void;
}

export async function launchChrome(): Promise<Browser> {
  const port = 9400 + Math.floor(Math.random() * 500);
  const proc: ChildProcess = spawn(
    chromePath!,
    ["--headless=new", "--disable-gpu", "--no-first-run", `--remote-debugging-port=${port}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), "cdp-"))}`, "about:blank"],
    { stdio: "ignore" },
  );

  let pageUrl: string | undefined;
  for (let i = 0; i < 75 && !pageUrl; i++) {
    try {
      const targets: { type: string; webSocketDebuggerUrl: string }[] = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
      pageUrl = targets.find((t) => t.type === "page")?.webSocketDebuggerUrl;
    } catch {
      /* Chrome not up yet */
    }
    if (!pageUrl) await new Promise((r) => setTimeout(r, 200));
  }
  if (!pageUrl) {
    proc.kill();
    throw new Error("Chrome did not start");
  }

  const ws = new WebSocket(pageUrl);
  await new Promise<void>((resolve, reject) => {
    ws.onopen = () => resolve();
    ws.onerror = () => reject(new Error("CDP websocket failed"));
  });
  let id = 0;
  const pending = new Map<number, (m: any) => void>();
  ws.onmessage = (m) => {
    const d = JSON.parse(String(m.data));
    pending.get(d.id)?.(d);
    pending.delete(d.id);
  };
  const send: Browser["send"] = (method, params = {}) =>
    new Promise((resolve) => {
      const i = ++id;
      pending.set(i, resolve);
      ws.send(JSON.stringify({ id: i, method, params }));
    });

  return {
    send,
    async evaluate(expression) {
      const r = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
      if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description ?? "evaluate failed");
      return r.result?.result?.value;
    },
    close() {
      ws.close();
      proc.kill();
    },
  };
}
