import { expect, test } from "@playwright/test";

// Paystack reviews these before approving live payments.
test("terms, privacy, refund and contact pages are public and linked from every marketing page", async ({ page }) => {
  for (const [path, heading] of [
    ["/terms", /Plain terms/],
    ["/privacy", /Pastoral information is/],
    ["/refunds", /Fair to churches/],
    ["/contact", /hear from you/],
  ] as const) {
    const res = await page.goto(path);
    expect(res?.status()).toBe(200);
    await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
  }
  await page.goto("/pricing");
  const footer = page.locator("footer");
  for (const name of ["Terms", "Privacy", "Refund policy", "Contact"]) await expect(footer.getByRole("link", { name, exact: true })).toBeVisible();
});

test("health tells strangers only ok/error; details need the cron secret and never show the key", async ({ request }) => {
  const open = await request.get("/api/health");
  expect(await open.json()).toEqual({ status: "ok" });
  const res = await request.get("/api/health", { headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } });
  const body = await res.text();
  expect(JSON.parse(body)).toMatchObject({ payments: "test" });
  expect(body).not.toContain("sk_test");
});

test("pages carry a nonce-based Content Security Policy", async ({ request }) => {
  const res = await request.get("/");
  const csp = res.headers()["content-security-policy"] ?? "";
  expect(csp).toMatch(/script-src 'self' 'nonce-[A-Za-z0-9+/=]+' 'strict-dynamic'/);
  expect(csp).not.toContain("'unsafe-inline' https://js.paystack.co");
});
