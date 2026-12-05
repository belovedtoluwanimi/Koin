/**
 * Records the guide videos into public/guide.
 * Usage: node scripts/guide-videos/record.mjs [slug …]   (no slugs = all)
 */
import { readdirSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { record } from "./lib.mjs";

const dir = path.resolve("scripts/guide-videos/videos");
const wanted = new Set(process.argv.slice(2));
for (const file of readdirSync(dir).filter((f) => f.endsWith(".mjs")).sort()) {
  const mod = await import(pathToFileURL(path.join(dir, file)).href);
  if (wanted.size && !wanted.has(mod.meta.slug)) continue;
  try {
    await record(mod.meta, mod.default);
  } catch (e) {
    console.error(`✗ ${mod.meta.slug}: ${String(e?.message ?? e).split("\n").slice(0, 3).join(" | ")}`);
  }
}
