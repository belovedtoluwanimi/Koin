#!/usr/bin/env node
/**
 * Renders the KOIN launch film (scripts/launch-film/film.html) to
 * public/media/koin-launch.mp4 plus a poster frame, frame by frame, with its
 * original score (scripts/launch-film/score.py). Needs Playwright's Chromium,
 * Python 3 with numpy, and ffmpeg.
 *
 *   node scripts/render-launch-film.mjs [--fps 30] [--scale 1.5]
 */
import { spawn, execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";

const arg = (name, d) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? Number(process.argv[i + 1]) : d;
};
const FPS = arg("fps", 30);
const SCALE = arg("scale", 1.5); // 1280×720 stage → 1920×1080
const root = resolve(import.meta.dirname, "..");
const film = pathToFileURL(join(root, "scripts/launch-film/film.html")).href;
const out = join(root, "public/media/koin-launch.mp4");
const poster = join(root, "public/media/koin-launch-poster.jpg");
const work = mkdtempSync(join(tmpdir(), "koin-film-"));
const wav = join(work, "score.wav");
const silent = join(work, "video.mp4");

execFileSync("python3", [join(root, "scripts/launch-film/score.py"), wav], { stdio: "inherit" });

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: SCALE });
page.on("pageerror", (e) => {
  throw e;
});
await page.goto(film);
await page.evaluate(() => document.fonts.ready);
await page.waitForTimeout(500);
const duration = await page.evaluate(() => window.FILM_DURATION);
const frames = Math.round(duration * FPS);

const ff = spawn("ffmpeg", ["-loglevel", "error", "-y", "-f", "image2pipe", "-framerate", String(FPS), "-c:v", "mjpeg", "-i", "-", "-c:v", "libx264", "-preset", "medium", "-crf", "20", "-pix_fmt", "yuv420p", silent], {
  stdio: ["pipe", "inherit", "inherit"],
});
const t0 = Date.now();
for (let i = 0; i < frames; i++) {
  await page.evaluate((t) => window.renderAt(t), i / FPS);
  const jpg = await page.screenshot({ type: "jpeg", quality: 92 });
  if (!ff.stdin.write(jpg)) await new Promise((r) => ff.stdin.once("drain", r));
  if (i % FPS === 0) process.stdout.write(`\r  frame ${i}/${frames}  (${Math.round((Date.now() - t0) / 1000)}s)`);
}
ff.stdin.end();
await new Promise((r, j) => ff.on("close", (c) => (c === 0 ? r() : j(new Error(`ffmpeg exited ${c}`)))));
await page.evaluate((t) => window.renderAt(t), duration - 1.5);
await page.screenshot({ path: poster, type: "jpeg", quality: 88 });
await browser.close();

execFileSync("ffmpeg", ["-loglevel", "error", "-y", "-i", silent, "-i", wav, "-c:v", "copy", "-c:a", "aac", "-b:a", "160k", "-shortest", "-movflags", "+faststart", out], { stdio: "inherit" });
rmSync(work, { recursive: true, force: true });
console.log(`\n✓ ${out}`);
