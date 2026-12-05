/**
 * Records guide videos of the real app with Playwright: a visible cursor that
 * glides to each click, captions along the bottom, and a title card. Output is
 * converted to H.264 MP4 with ffmpeg, plus a poster frame.
 *
 * Needs the app running (BASE_URL, default http://localhost:3100) with the demo
 * data (npm run db:seed -- --reset). All people and churches are fictional.
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, readdirSync, rmSync } from "node:fs";
import path from "node:path";
import { chromium } from "@playwright/test";

export const BASE = process.env.BASE_URL ?? "http://localhost:3100";
export const PASSWORD = "koin-demo-2026";
export const OUT = path.resolve("public/guide");
const SIZE = { width: 1280, height: 720 };

const OVERLAY = `
(() => {
  if (window.__guide) return;
  window.__guide = true;
  const style = document.createElement("style");
  style.textContent = \`
    #g-cursor{position:fixed;z-index:2147483647;width:22px;height:22px;margin:-4px 0 0 -4px;pointer-events:none;transition:transform .12s ease;filter:drop-shadow(0 2px 3px rgba(0,0,0,.35))}
    #g-cursor.down{transform:scale(.82)}
    #g-ring{position:fixed;z-index:2147483646;width:44px;height:44px;margin:-22px 0 0 -22px;border-radius:50%;border:3px solid rgba(16,122,91,.75);pointer-events:none;opacity:0}
    #g-ring.on{animation:gring .55s ease-out}
    @keyframes gring{from{opacity:1;transform:scale(.4)}to{opacity:0;transform:scale(1.4)}}
    #g-cap{position:fixed;z-index:2147483645;left:50%;bottom:26px;transform:translateX(-50%);max-width:1040px;padding:12px 22px;border-radius:14px;background:rgba(15,20,18,.88);color:#fff;font:500 21px/1.35 system-ui,-apple-system,Segoe UI,sans-serif;text-align:center;box-shadow:0 10px 30px rgba(0,0,0,.25);pointer-events:none;transition:opacity .25s}
    #g-cap:empty{opacity:0}
    #g-step{display:inline-block;margin-right:10px;padding:1px 9px;border-radius:999px;background:#107a5b;font-size:15px;font-weight:700;vertical-align:2px}
  \`;
  const add = () => {
    document.head.appendChild(style);
    const c = document.createElement("div");
    c.id = "g-cursor";
    c.innerHTML = '<svg viewBox="0 0 24 24" width="22" height="22"><path d="M3 2l7 19 2.6-7.4L20 11z" fill="#0f1412" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>';
    const r = document.createElement("div");
    r.id = "g-ring";
    const cap = document.createElement("div");
    cap.id = "g-cap";
    document.body.append(c, r, cap);
    const pos = JSON.parse(sessionStorage.getItem("g-pos") || '{"x":640,"y":360}');
    c.style.left = pos.x + "px"; c.style.top = pos.y + "px";
    const saved = sessionStorage.getItem("g-cap");
    if (saved) cap.innerHTML = saved;
    addEventListener("mousemove", (e) => { c.style.left = e.clientX + "px"; c.style.top = e.clientY + "px"; sessionStorage.setItem("g-pos", JSON.stringify({x:e.clientX,y:e.clientY})); }, true);
    addEventListener("mousedown", (e) => { c.classList.add("down"); r.style.left = e.clientX + "px"; r.style.top = e.clientY + "px"; r.classList.remove("on"); void r.offsetWidth; r.classList.add("on"); }, true);
    addEventListener("mouseup", () => c.classList.remove("down"), true);
  };
  if (document.body) add(); else addEventListener("DOMContentLoaded", add);
})();
`;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Signs in once (not recorded) and returns the browser storage state. */
async function signedInState(browser, email) {
  const ctx = await browser.newContext({ viewport: SIZE });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/login`);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL(/\/w\//, { timeout: 30_000 });
  const state = await ctx.storageState();
  await ctx.close();
  return state;
}

/**
 * Records one video. `fn` receives a director with:
 * say(text, ms) · step(n, text, ms) · go(path) · click(locator) · type(locator, text) · pick(locator, option) · pause(ms) · scroll(y) · page
 */
export async function record({ slug, title, subtitle, as, theme = "light" }, fn) {
  mkdirSync(OUT, { recursive: true });
  const tmp = path.join(OUT, `.tmp-${slug}`);
  rmSync(tmp, { recursive: true, force: true });
  const browser = await chromium.launch();
  const storageState = as ? await signedInState(browser, as) : undefined;
  const context = await browser.newContext({ viewport: SIZE, storageState, colorScheme: theme, recordVideo: { dir: tmp, size: SIZE }, deviceScaleFactor: 1 });
  await context.addInitScript(OVERLAY);
  const page = await context.newPage();

  // Title card.
  await page.setContent(`<html><body style="margin:0;height:100vh;display:grid;place-items:center;background:#f6f3ec;font-family:system-ui,-apple-system,Segoe UI,sans-serif">
    <div style="text-align:center">
      <div style="font:700 15px system-ui;letter-spacing:.18em;color:#107a5b;text-transform:uppercase">KOIN guide</div>
      <div style="margin-top:14px;font:600 52px Georgia,serif;color:#0f1412">${title}</div>
      <div style="margin-top:12px;font:400 22px system-ui;color:#5b6660">${subtitle ?? ""}</div>
    </div></body></html>`);
  await sleep(2600);

  const caption = async (html) => {
    await page.evaluate((h) => {
      sessionStorage.setItem("g-cap", h);
      const el = document.getElementById("g-cap");
      if (el) el.innerHTML = h;
    }, html).catch(() => {});
  };
  const esc = (s) => s.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);
  const moveTo = async (loc) => {
    await loc.scrollIntoViewIfNeeded().catch(() => {});
    const box = await loc.boundingBox();
    if (!box) return;
    await page.mouse.move(box.x + Math.min(box.width / 2, 120), box.y + box.height / 2, { steps: 22 });
    await sleep(250);
  };
  const d = {
    page,
    pause: sleep,
    say: async (text, ms = 2600) => {
      await caption(esc(text));
      await sleep(ms);
    },
    step: async (n, text, ms = 2600) => {
      await caption(`<span id="g-step">${n}</span>${esc(text)}`);
      await sleep(ms);
    },
    clear: () => caption(""),
    go: async (p) => {
      await page.goto(`${BASE}${p}`);
      await page.waitForLoadState("networkidle").catch(() => {});
      await sleep(700);
    },
    hover: async (loc) => moveTo(loc),
    click: async (loc, after = 900) => {
      await moveTo(loc);
      await loc.click();
      await page.waitForLoadState("networkidle").catch(() => {});
      await sleep(after);
    },
    type: async (loc, text) => {
      await moveTo(loc);
      await loc.click();
      await loc.pressSequentially(text, { delay: 28 });
      await sleep(350);
    },
    pick: async (loc, option) => {
      await moveTo(loc);
      await loc.selectOption(option);
      await sleep(700);
    },
    scroll: async (y) => {
      await page.mouse.wheel(0, y);
      await sleep(900);
    },
  };

  try {
    await fn(d);
    await d.clear();
    await sleep(600);
  } finally {
    await page.close();
    await context.close();
    await browser.close();
  }

  const webm = readdirSync(tmp).find((f) => f.endsWith(".webm"));
  const mp4 = path.join(OUT, `${slug}.mp4`);
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", path.join(tmp, webm), "-c:v", "libx264", "-preset", "slow", "-crf", "30", "-pix_fmt", "yuv420p", "-movflags", "+faststart", "-an", mp4]);
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-ss", "4", "-i", mp4, "-frames:v", "1", "-q:v", "4", path.join(OUT, `${slug}.jpg`)]);
  const secs = Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", mp4]).toString().trim());
  rmSync(tmp, { recursive: true, force: true });
  console.log(`✓ ${slug}.mp4 · ${Math.round(secs)}s`);
  return secs;
}

