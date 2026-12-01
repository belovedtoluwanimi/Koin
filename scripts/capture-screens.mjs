/**
 * Captures REAL screenshots of the running KOIN app for the marketing site.
 * Usage: start the app (npm run dev), seed demo data (npm run db:seed), then
 *   node scripts/capture-screens.mjs [baseUrl]
 * Re-runnable: routes that don't return 200 are skipped.
 * THEME=dark captures the dark-mode set as <name>-dark.png.
 */
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";

const BASE = process.argv[2] ?? process.env.APP_URL ?? "http://localhost:3000";
const OUT = new URL("../public/screens/", import.meta.url).pathname;
const ORG = "/w/grace-city";
const DARK = process.env.THEME === "dark";
mkdirSync(OUT, { recursive: true });

async function login(context) {
  const page = await context.newPage();
  await page.goto(`${BASE}/login`);
  await page.fill('input[name="email"]', "admin@gracecity.demo");
  await page.fill('input[name="password"]', "koin-demo-2026");
  await page.click('button[type="submit"]');
  await page.waitForURL(/\/w\//, { timeout: 60_000 });
  // Sign-in restores the account's saved theme; override it for this capture.
  await context.addCookies([{ name: "koin_theme", value: DARK ? "dark" : "light", url: BASE }]);
  return page;
}

async function shoot(page, path, name) {
  const res = await page.goto(`${BASE}${path}`, { waitUntil: "networkidle", timeout: 90_000 }).catch(() => null);
  if (!res || res.status() !== 200) {
    console.log(`skip  ${name.padEnd(20)} ${path} (${res?.status() ?? "error"})`);
    return false;
  }
  // Hide the Next.js dev indicator if present.
  await page.addStyleTag({ content: "nextjs-portal{display:none!important}" });
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${OUT}${name}${DARK ? "-dark" : ""}.png` });
  console.log(`saved ${name.padEnd(20)} ${path}`);
  return true;
}

const browser = await chromium.launch();
try {
  const desktop = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  const page = await login(desktop);

  // Find Sarah Johnson's profile (seeded) via the permission-filtered search API.
  let personPath = null;
  const search = await page.request.get(`${BASE}/api/v1/orgs/grace-city/search?q=Sarah%20Johnson`).catch(() => null);
  if (search?.ok()) {
    const json = await search.json();
    const hit = json.results?.find((r) => r.type === "Person");
    if (hit) personPath = `${ORG}${hit.href}`;
  }

  const routes = [
    [ORG, "dashboard"],
    [`${ORG}/people`, "people"],
    [personPath, "profile"],
    [`${ORG}/follow-up`, "follow-up"],
    [`${ORG}/care`, "care"],
    [`${ORG}/prayer`, "prayer"],
    [`${ORG}/discipleship`, "discipleship"],
  ];
  for (const [path, name] of routes) if (path) await shoot(page, path, name);
  if (!personPath) console.log("skip  profile              (search API unavailable)");

  const mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  const m = await login(mobile);
  await shoot(m, ORG, "mobile-dashboard");
  await shoot(m, `${ORG}/follow-up`, "mobile-follow-up");
  await shoot(m, `${ORG}/prayer`, "mobile-prayer");
} finally {
  await browser.close();
}
