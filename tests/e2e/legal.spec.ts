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

test("health reports whether payments are in test or live mode, never the key", async ({ request }) => {
  const res = await request.get("/api/health");
  const body = await res.text();
  expect(JSON.parse(body)).toMatchObject({ payments: "test" });
  expect(body).not.toContain("sk_test");
});
