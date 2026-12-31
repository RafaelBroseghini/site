import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const DIST = path.join(ROOT, "dist");

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
  ".json": "application/json; charset=utf-8",
  ".ico": "image/x-icon",
};

export const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

export function findChromium() {
  if (process.env.CHROME_PATH && fs.existsSync(process.env.CHROME_PATH)) {
    return process.env.CHROME_PATH;
  }
  const cacheDirs = [
    path.join(os.homedir(), ".cache", "ms-playwright"),
    "/root/.cache/ms-playwright",
  ];
  for (const dir of cacheDirs) {
    if (!fs.existsSync(dir)) continue;
    const entries = fs
      .readdirSync(dir)
      .filter(name => name.startsWith("chromium"))
      .sort()
      .reverse();
    for (const entry of entries) {
      const candidates = [
        path.join(
          dir,
          entry,
          "chrome-headless-shell-linux64",
          "chrome-headless-shell"
        ),
        path.join(dir, entry, "chrome-linux", "chrome"),
        path.join(dir, entry, "chrome-linux64", "chrome"),
      ];
      for (const candidate of candidates) {
        if (fs.existsSync(candidate)) return candidate;
      }
    }
  }
  for (const bin of [
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/usr/bin/google-chrome",
  ]) {
    if (fs.existsSync(bin)) return bin;
  }
  throw new Error(
    "No Chromium binary found. Set CHROME_PATH or install Playwright Chromium."
  );
}

function createStaticServer() {
  return http.createServer((req, res) => {
    const pathname = new URL(req.url, "http://127.0.0.1").pathname;
    let filePath = path.join(DIST, pathname === "/" ? "index.html" : pathname);
    if (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) {
      filePath = path.join(filePath, "index.html");
    }
    if (!fs.existsSync(filePath)) {
      res.writeHead(404);
      res.end("Not found");
      return;
    }
    const ext = path.extname(filePath);
    res.writeHead(200, {
      "Content-Type": MIME[ext] || "application/octet-stream",
    });
    fs.createReadStream(filePath).pipe(res);
  });
}

export class CdpSession {
  constructor(ws) {
    this.ws = ws;
    this.nextId = 1;
    this.pending = new Map();
    this.errors = [];
    ws.addEventListener("message", ev => {
      const msg = JSON.parse(ev.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message));
        else resolve(msg.result);
      } else if (msg.method === "Runtime.exceptionThrown") {
        this.errors.push(
          msg.params?.exceptionDetails?.exception?.description ||
            msg.params?.exceptionDetails?.text ||
            "Runtime exception"
        );
      } else if (
        msg.method === "Runtime.consoleAPICalled" &&
        msg.params?.type === "error"
      ) {
        this.errors.push(
          (msg.params.args || [])
            .map(a => a.value ?? a.description ?? "")
            .join(" ")
        );
      }
    });
  }

  send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = this.nextId++;
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async eval(expression) {
    const res = await this.send("Runtime.evaluate", {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (res.exceptionDetails) {
      throw new Error(
        res.exceptionDetails.exception?.description ||
          res.exceptionDetails.text ||
          "Evaluation failed"
      );
    }
    return res.result?.value;
  }

  async waitFor(expression, timeoutMs = 8000) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const value = await this.eval(expression);
      if (value) return value;
      await sleep(60);
    }
    throw new Error(`Timed out waiting for: ${expression}`);
  }

  async getLanyardState() {
    return this.eval(
      `document.querySelector("[data-lanyard-stage]")?.__lanyardState?.() ?? null`
    );
  }

  async setViewport(width, height, mobile = false) {
    await this.send("Emulation.setDeviceMetricsOverride", {
      width,
      height,
      deviceScaleFactor: 1,
      mobile,
    });
  }

  async navigate(url) {
    await this.send("Page.navigate", { url });
  }

  async mouseMove(x, y, buttons = 0) {
    await this.send("Input.dispatchMouseEvent", {
      type: "mouseMoved",
      x: Math.round(x),
      y: Math.round(y),
      buttons,
    });
  }

  async mouseDown(x, y) {
    await this.send("Input.dispatchMouseEvent", {
      type: "mousePressed",
      x: Math.round(x),
      y: Math.round(y),
      button: "left",
      buttons: 1,
      clickCount: 1,
    });
  }

  async mouseUp(x, y) {
    await this.send("Input.dispatchMouseEvent", {
      type: "mouseReleased",
      x: Math.round(x),
      y: Math.round(y),
      button: "left",
      buttons: 0,
      clickCount: 1,
    });
  }

  async clickSelector(selector) {
    const rect = await this.waitFor(
      `(() => {
      const el = document.querySelector(${JSON.stringify(selector)});
      if (!el) return null;
      el.scrollIntoView({ block: "center", inline: "nearest" });
      const r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) return null;
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      const hit = document.elementFromPoint(cx, cy);
      if (!hit || !hit.closest(${JSON.stringify(selector)})) return null;
      return { x: cx, y: cy, w: r.width, h: r.height };
    })()`,
      8000
    );
    await this.mouseMove(rect.x, rect.y);
    await this.mouseDown(rect.x, rect.y);
    await this.mouseUp(rect.x, rect.y);
  }

  close() {
    this.ws.close();
  }
}

export async function launchBrowserSession({
  width = 1440,
  height = 900,
  mode = "dist",
} = {}) {
  let server = null;
  let devProc = null;
  let baseUrl;

  if (mode === "dev") {
    const devPort = 4400 + Math.floor(Math.random() * 400);
    devProc = spawn(
      "npx",
      ["astro", "dev", "--port", String(devPort), "--host", "127.0.0.1"],
      {
        cwd: ROOT,
        env: {
          ...process.env,
          XDG_CONFIG_HOME: "/tmp",
          ASTRO_TELEMETRY_DISABLED: "1",
        },
        stdio: "ignore",
      }
    );
    baseUrl = `http://127.0.0.1:${devPort}`;
    let ready = false;
    for (let i = 0; i < 80; i++) {
      try {
        const res = await fetch(`${baseUrl}/`);
        if (res.ok) {
          ready = true;
          break;
        }
      } catch {
        // wait for dev server
      }
      await sleep(250);
    }
    assert.ok(ready, "Failed to start astro dev server for E2E test");
  } else {
    assert.ok(
      fs.existsSync(path.join(DIST, "index.html")),
      "dist/index.html not found — run `npm run build` before E2E tests"
    );
    server = createStaticServer();
    await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  }

  const chrome = findChromium();
  const debugPort = 9300 + Math.floor(Math.random() * 500);
  const browserProc = spawn(
    chrome,
    [
      `--remote-debugging-port=${debugPort}`,
      "--no-sandbox",
      "--disable-gpu-sandbox",
      "--use-gl=angle",
      "--use-angle=swiftshader",
      "--enable-unsafe-swiftshader",
      `--window-size=${width},${height}`,
      "about:blank",
    ],
    { stdio: "ignore" }
  );

  let wsUrl;
  for (let i = 0; i < 60; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${debugPort}/json`);
      const pages = await res.json();
      const page = pages.find(p => p.type === "page");
      if (page) {
        wsUrl = page.webSocketDebuggerUrl;
        break;
      }
    } catch {
      // wait for CDP port
    }
    await sleep(120);
  }
  assert.ok(wsUrl, "Failed to connect to headless Chromium CDP");

  const ws = new WebSocket(wsUrl);
  await new Promise(resolve =>
    ws.addEventListener("open", resolve, { once: true })
  );
  const cdp = new CdpSession(ws);
  await cdp.send("Page.enable");
  await cdp.send("Runtime.enable");
  await cdp.setViewport(width, height, false);

  return {
    baseUrl,
    cdp,
    close() {
      cdp.close();
      browserProc.kill();
      server?.close();
      devProc?.kill();
    },
  };
}
