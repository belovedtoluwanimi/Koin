import { expect, test } from "@playwright/test";
import { db, login } from "./helpers";

const stamp = () => Date.now().toString().slice(-7);

test.beforeEach(async () => {
  await db((sql) => sql`delete from rate_limits where key like 'login:%'`);
});
// Leave no KOIN-wide banner behind for other tests.
test.afterAll(async () => {
  await db((sql) => sql`delete from platform_announcements where title like 'E2E KOIN %'`);
});

test("the KOIN team announces to every church: banner, badge, leaders-only, and removing it", async ({ page }) => {
  test.setTimeout(120_000);
  const s = stamp();
  const news = `E2E KOIN news ${s}`;
  const leaders = `E2E KOIN leaders ${s}`;

  // KOIN staff (PLATFORM_ADMIN_EMAILS) post from /platform.
  await login(page, "admin@gracecity.demo");
  await page.goto("/platform/announcements");
  await expect(page.getByRole("heading", { name: "Announcements to churches" })).toBeVisible();
  await page.getByLabel("Title", { exact: true }).fill(news);
  await page.getByLabel("Message", { exact: true }).fill("Planned maintenance on *Saturday* from 1am to 2am.");
  await page.getByLabel("Button text").fill("Read more");
  await page.getByLabel("Button link").fill("status.example.com");
  await page.getByLabel("Mark as important").check();
  await page.getByRole("button", { name: "Post to all churches" }).click();
  await expect(page.getByRole("status").filter({ hasText: /Posted to \d+ people/ })).toBeVisible();
  await expect(page.getByLabel("Title", { exact: true })).toHaveValue("");
  await page.getByLabel("Title", { exact: true }).fill(leaders);
  await page.getByLabel("Message", { exact: true }).fill("Owners and pastors: new billing page.");
  await page.getByLabel("Who should see it?").selectOption("leaders");
  await page.getByRole("button", { name: "Post to all churches" }).click();
  await expect(page.getByTestId("platform-announcement").filter({ hasText: leaders })).toBeVisible();

  // A follow-up leader: the important one shows as a banner and on Announcements; the leaders-only one doesn't.
  await login(page, "john@gracecity.demo");
  const banner = page.getByTestId("koin-banner");
  await expect(banner).toContainText(news);
  await expect(page.getByRole("link", { name: /Announcements/ }).first()).toContainText(/\d/);
  await banner.getByRole("link", { name: "Read it" }).click();
  const item = page.getByTestId("from-koin").filter({ hasText: news });
  await expect(item.getByRole("heading", { name: news })).toBeVisible();
  await expect(item.getByRole("link", { name: /Read more/ })).toHaveAttribute("href", "https://status.example.com");
  await expect(page.getByTestId("from-koin").filter({ hasText: leaders })).toHaveCount(0);
  // Read now: the banner is gone on the next page.
  await page.goto("/w/grace-city");
  await expect(page.getByTestId("koin-banner")).toHaveCount(0);
  // Not KOIN staff: the platform page explains how to get access instead.
  await page.goto("/platform/announcements");
  await expect(page.getByTestId("platform-not-allowed")).toBeVisible();

  // A pastor sees the leaders-only announcement too.
  await login(page, "david@gracecity.demo");
  await page.goto("/w/grace-city/announcements");
  await expect(page.getByTestId("from-koin").filter({ hasText: leaders })).toBeVisible();

  // KOIN staff see who has read it, and remove it.
  await login(page, "admin@gracecity.demo");
  await page.goto("/platform/announcements");
  const posted = page.getByTestId("platform-announcement").filter({ hasText: news });
  await expect(posted.getByTestId("platform-seen")).toContainText(/Seen by [1-9]/);
  await posted.getByRole("button", { name: "Remove" }).click();
  await expect(page.getByTestId("platform-announcement").filter({ hasText: news })).toHaveCount(0);
  await page.goto("/w/grace-city/announcements");
  await expect(page.getByTestId("from-koin").filter({ hasText: news })).toHaveCount(0);
});
