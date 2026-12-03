#!/usr/bin/env node
/**
 * Renders the KOIN brand book (scripts/brand-book/brand-book.html) to
 * public/brand/koin-brand-identity.pdf with Playwright's Chromium.
 *
 *   node scripts/render-brand-book.mjs
 */
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";

const root = resolve(import.meta.dirname, "..");
const src = pathToFileURL(join(root, "scripts/brand-book/brand-book.html")).href;
const out = join(root, "public/brand/koin-brand-identity.pdf");

const browser = await chromium.launch();
const page = await browser.newPage();
await page.goto(src, { waitUntil: "networkidle" });
await page.evaluate(() => document.fonts.ready);
await page.pdf({ path: out, width: "297mm", height: "210mm", printBackground: true, preferCSSPageSize: true });
await browser.close();
console.log(`✓ ${out}`);
