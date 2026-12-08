import { expect, test, type Page } from "@playwright/test";

/**
 * The public demo (/demo). The demo church is built by the first visitor if it doesn't exist yet,
 * so the first test allows time for that.
 */

const DEMO_MESSAGE = /This is the demo church, so changes aren't saved/;

async function openAs(page: Page, persona: "pastor" | "followup" | "leader", button: string) {
  await page.goto("/demo");
  await page.getByTestId(`persona-${persona}`).getByRole("button", { name: button }).click();
  await page.waitForURL(/\/w\/demo$/, { timeout: 120_000 });
  await expect(page.getByTestId("demo-banner")).toBeVisible();
}

/** Visits every page linked from the current one (inside the demo church) and checks each loads. */
async function crawl(page: Page, extra: string[] = []) {
  const hrefs = await page.locator('a[href^="/w/demo"]').evaluateAll((as) => as.map((a) => a.getAttribute("href")!));
  const seen = new Set<string>();
  const failed: string[] = [];
  for (const href of [...new Set([...hrefs, ...extra])]) {
    const path = href.split("#")[0]!;
    if (seen.has(path)) continue;
    seen.add(path);
    const res = await page.goto(path);
    const broken = (res?.status() ?? 500) >= 400 || (await page.getByText("We couldn't load this page.").isVisible());
    if (broken) failed.push(`${path} (${res?.status()})`);
  }
  expect(failed, `pages that failed: ${failed.join(", ")}`).toEqual([]);
  return seen.size;
}

test.describe.configure({ timeout: 300_000 });

test("the pastor can look at every page but change nothing", async ({ page }) => {
  await openAs(page, "pastor", "Look around as Pastor David");
  await expect(page.getByTestId("demo-banner")).toContainText("Pastor David Okonkwo");

  // Every page in the menu loads, read-only (the database refuses writes for the demo church).
  await page.goto("/w/demo/people");
  const person = await page.locator('a[href^="/w/demo/people/"]').evaluateAll((as) => as.map((a) => a.getAttribute("href")!).find((h) => /people\/[0-9a-f-]{36}$/.test(h)));
  await page.goto("/w/demo");
  const pages = await crawl(page, [person!, "/w/demo/notifications", "/w/demo/admin", "/w/demo/admin/organization", "/w/demo/admin/team", "/w/demo/admin/integrations", "/w/demo/admin/billing", "/account/security"]);
  expect(pages).toBeGreaterThan(15);

  // Changes are turned away with a clear message.
  await page.goto("/w/demo/prayer");
  await page.getByRole("button", { name: "New request" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Prayer request").fill("Demo visitors can't save this.");
  await dialog.getByRole("button", { name: "Add request" }).click();
  await expect(dialog.getByText(DEMO_MESSAGE)).toBeVisible();
});

test("the follow-up volunteer and home cell leader see their own views", async ({ page }) => {
  await openAs(page, "followup", "Look around as Ada");
  await expect(page.getByTestId("demo-banner")).toContainText("Ada Nwosu");
  await crawl(page);

  // Switching person from the banner.
  await page.getByTestId("demo-banner").getByRole("link", { name: "Switch person" }).click();
  await page.getByTestId("persona-leader").getByRole("button", { name: "Look around as Kunle" }).click();
  await page.waitForURL(/\/w\/demo$/);
  await expect(page.getByTestId("demo-banner")).toContainText("Kunle Coker");
  await crawl(page);

  // Leaving the demo signs out and goes to sign-up.
  await page.getByTestId("demo-banner").getByRole("button", { name: "Start your own church" }).click();
  await page.waitForURL(/\/signup$/);
  await page.goto("/w/demo");
  await page.waitForURL(/\/login/);
});

test("the demo church's public page works, but its forms save nothing and it has no member app", async ({ page }) => {
  await page.goto("/c/demo/prayer");
  await page.getByLabel("Your prayer request").fill("A prayer that should never be saved in the demo.");
  await page.getByRole("button", { name: "Send prayer request" }).click();
  await expect(page.getByText(DEMO_MESSAGE)).toBeVisible();

  const res = await page.goto("/m/demo/login");
  expect(res?.status()).toBe(404);
});
