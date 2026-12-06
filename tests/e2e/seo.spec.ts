import { expect, test } from "@playwright/test";

/** Every sitemap URL is a live, indexable page whose canonical link points to itself; private areas stay out. */
test("sitemap, canonical links, robots and structured data agree", async ({ request }) => {
  const robots = await (await request.get("/robots.txt")).text();
  for (const p of ["/w/", "/api/", "/account/", "/platform"]) expect(robots).toContain(`Disallow: ${p}`);
  const sitemapUrl = robots.match(/^Sitemap: (.+)$/m)![1]!;
  const origin = new URL(sitemapUrl).origin;

  const xml = await (await request.get("/sitemap.xml")).text();
  const urls = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]!);
  expect(urls.length).toBeGreaterThanOrEqual(10);
  for (const u of urls) {
    expect(new URL(u).origin).toBe(origin);
    expect(u).not.toMatch(/\/(w|api|account|platform|login|app)(\/|$)/);
    const path = new URL(u).pathname;
    const res = await request.get(path, { maxRedirects: 0 });
    expect(res.status(), path).toBe(200);
    const html = await res.text();
    const canonicals = [...html.matchAll(/<link rel="canonical" href="([^"]+)"/g)].map((m) => m[1]);
    expect(canonicals, path).toEqual([u]);
    expect(html, path).not.toMatch(/<meta name="robots" content="[^"]*noindex/);
    expect(html, path).toContain(`<meta property="og:url" content="${u}"`);
    expect(html, path).toContain('name="google-site-verification"');
  }

  // The home page describes KOIN, its product and site; other pages carry breadcrumbs.
  const home = await (await request.get("/")).text();
  const ld = JSON.parse(home.match(/<script type="application\/ld\+json">([^<]+)<\/script>/)![1]!) as { "@type": string }[];
  expect(ld.map((x) => x["@type"])).toEqual(["Organization", "WebSite", "SoftwareApplication"]);
  expect(JSON.stringify(ld)).not.toMatch(/aggregateRating|review/i);
  expect(await (await request.get("/pricing")).text()).toContain('"@type":"BreadcrumbList"');

  // Sign-in pages aren't indexed; private pages send visitors to sign in.
  expect(await (await request.get("/login")).text()).toMatch(/<meta name="robots" content="noindex/);
  expect((await request.get("/w/grace-city", { maxRedirects: 0 })).status()).toBe(307);
});
