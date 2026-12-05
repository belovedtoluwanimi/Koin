import { existsSync } from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { ALL_SECTIONS } from "../../src/content/guide";

test("the guide covers every role with a video and written steps", async ({ page }) => {
  await page.goto("/guide");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("How to use KOIN");
  for (const title of ["Follow-Up Leader", "Follow-Up Team", "Sunday School Superintendent", "Pastors"]) {
    await expect(page.getByRole("heading", { level: 3, name: title, exact: true })).toBeVisible();
  }
  // Every section with a video has its file and poster in public/guide.
  for (const s of ALL_SECTIONS) {
    if (!s.video) continue;
    expect(existsSync(path.resolve("public/guide", `${s.video}.mp4`)), `${s.video}.mp4`).toBe(true);
    expect(existsSync(path.resolve("public/guide", `${s.video}.jpg`)), `${s.video}.jpg`).toBe(true);
  }
  const video = page.locator("#follow-up-leader video");
  await expect(video).toHaveAttribute("poster", "/guide/follow-up-leader.jpg");
  const res = await page.request.get("/guide/follow-up-leader.mp4");
  expect(res.status()).toBe(200);
  // The contents link jumps to the section.
  await page.getByRole("navigation", { name: "Guide contents" }).getByRole("link", { name: "Follow-Up Team" }).click();
  await expect(page).toHaveURL(/#follow-up-team$/);
});
