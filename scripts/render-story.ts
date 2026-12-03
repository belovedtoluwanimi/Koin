/**
 * Renders the KOIN story film (src/components/marketing/film) to a real video.
 *
 *   npx next build && npx next start -p 3300        # in another terminal
 *   BASE_URL=http://localhost:3300 npx tsx scripts/render-story.ts
 *
 * Opens /film?render=1 — a full-bleed stage whose every frame is a pure
 * function of time — steps it frame by frame (window.__film.seek), screenshots
 * each frame and pipes the JPEGs into ffmpeg. The soundtrack is the same pad
 * the browser plays, synthesized offline. Outputs:
 *   public/media/koin-story.mp4          H.264 / yuv420p / AAC, faststart
 *   public/media/koin-story-poster.jpg   the closing frame
 *
 * Env: BASE_URL, THEME (dark | light, default dark), FPS (default 30),
 *      SCALE (multiplier over 1280×720, default 1.5 → 1920×1080),
 *      FFMPEG (default /usr/bin/ffmpeg), FROM/TO (seconds, for quick previews).
 */
import { spawn } from "node:child_process";
import { mkdirSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { chromium } from "@playwright/test";
import { synthesize } from "../src/components/marketing/film/score";
import { DURATION } from "../src/components/marketing/film/timeline";

const BASE_URL = process.env.BASE_URL ?? "http://localhost:3300";
const THEME = process.env.THEME === "light" ? "light" : "dark";
const FPS = Number(process.env.FPS ?? 30);
const SCALE = Number(process.env.SCALE ?? 1.5);
const FFMPEG = process.env.FFMPEG ?? "/usr/bin/ffmpeg";
const FROM = Number(process.env.FROM ?? 0);
const TO = Math.min(DURATION, Number(process.env.TO ?? DURATION));
const OUT_DIR = join(process.cwd(), "public", "media");
const OUT = resolve(OUT_DIR, process.env.OUT ?? "koin-story.mp4");
const POSTER = join(OUT_DIR, "koin-story-poster.jpg");
const RATE = 44100;

function writeWav(path: string, samples: Float32Array, rate: number) {
  const data = Buffer.alloc(samples.length * 2);
  for (let i = 0; i < samples.length; i++) data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, samples[i]!)) * 32767), i * 2);
  const h = Buffer.alloc(44);
  h.write("RIFF", 0);
  h.writeUInt32LE(36 + data.length, 4);
  h.write("WAVE", 8);
  h.write("fmt ", 12);
  h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20); // PCM
  h.writeUInt16LE(2, 22); // stereo
  h.writeUInt32LE(rate, 24);
  h.writeUInt32LE(rate * 4, 28);
  h.writeUInt16LE(4, 32);
  h.writeUInt16LE(16, 34);
  h.write("data", 36);
  h.writeUInt32LE(data.length, 40);
  writeFileSync(path, Buffer.concat([h, data]));
}

async function main() {
  mkdirSync(OUT_DIR, { recursive: true });
  const wav = join(tmpdir(), `koin-story-${process.pid}.wav`);
  writeWav(wav, synthesize(RATE), RATE);

  const browser = await chromium.launch();
  // A native-size viewport: CDP capture ignores deviceScaleFactor. The stage scales with its width.
  const page = await browser.newPage({ viewport: { width: Math.round(1280 * SCALE), height: Math.round(720 * SCALE) } });
  await page.goto(`${BASE_URL}/film?render=1&theme=${THEME}`, { waitUntil: "load", timeout: 180_000 });
  await page.waitForFunction(() => !!window.__film, null, { timeout: 60_000 });
  await page.evaluate(() => document.fonts.ready);

  const ff = spawn(
    FFMPEG,
    [
      "-y",
      "-loglevel", "error",
      "-f", "image2pipe",
      "-framerate", String(FPS),
      "-c:v", "mjpeg",
      "-i", "-",
      "-ss", String(FROM),
      "-i", wav,
      "-map", "0:v",
      "-map", "1:a",
      "-c:v", "libx264",
      "-preset", "slow",
      "-tune", "animation",
      "-crf", "23",
      "-maxrate", "720k",
      "-bufsize", "1440k",
      "-pix_fmt", "yuv420p",
      "-profile:v", "high",
      "-c:a", "aac",
      "-b:a", "96k",
      "-shortest",
      "-movflags", "+faststart",
      "-metadata", "title=The story of KOIN",
      OUT,
    ],
    { stdio: ["pipe", "inherit", "inherit"] },
  );
  const done = new Promise<void>((resolve, reject) => ff.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg exited with ${code}`)))));

  // Raw CDP capture is several times faster than page.screenshot().
  const cdp = await page.context().newCDPSession(page);
  const capture = async () => {
    const { data } = await cdp.send("Page.captureScreenshot", { format: "jpeg", quality: 92, optimizeForSpeed: true });
    return Buffer.from(data, "base64");
  };

  const frames = Math.round((TO - FROM) * FPS);
  const started = Date.now();
  for (let f = 0; f <= frames; f++) {
    const t = FROM + f / FPS;
    await page.evaluate((v) => window.__film!.seek(v), t);
    const jpg = await capture();
    if (!ff.stdin.write(jpg)) await new Promise((r) => ff.stdin.once("drain", r));
    if (f % (FPS * 5) === 0) {
      const el = (Date.now() - started) / 1000;
      console.log(`frame ${f}/${frames}  t=${t.toFixed(1)}s  ${el.toFixed(0)}s elapsed`);
    }
  }
  ff.stdin.end();
  await done;

  // Poster: the closing frame — the KOIN mark, made of the people it holds.
  await page.evaluate((v) => window.__film!.seek(v), DURATION - 0.5);
  writeFileSync(POSTER, await page.screenshot({ type: "jpeg", quality: 88 }));
  await browser.close();

  const mb = (p: string) => (statSync(p).size / 1024 / 1024).toFixed(2);
  console.log(`\n${OUT}  ${mb(OUT)} MB  (${(TO - FROM).toFixed(1)} s @ ${FPS} fps, ${1280 * SCALE}×${720 * SCALE}, ${THEME})`);
  console.log(`${POSTER}  ${mb(POSTER)} MB`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
