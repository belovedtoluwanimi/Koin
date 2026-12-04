import { expect, test } from "@playwright/test";

const time = async (page: import("@playwright/test").Page) => Number(await page.getByTestId("film-progress").getAttribute("data-time"));

test("the home page film plays, pauses, scrubs by chapter and replays", async ({ page }) => {
  await page.goto("/");
  const film = page.getByRole("region", { name: /The story of KOIN/ });
  await film.scrollIntoViewIfNeeded();

  // Poster with a big play button.
  await page.getByRole("button", { name: "Play the story of KOIN" }).click();
  await expect(page.getByRole("button", { name: "Pause" })).toBeVisible();
  await expect.poll(() => time(page)).toBeGreaterThan(0.5);

  // Pause stops the clock.
  await page.getByRole("button", { name: "Pause" }).click();
  await expect(page.getByRole("button", { name: "Play", exact: true })).toBeVisible();
  const paused = await time(page);
  await page.waitForTimeout(600);
  expect(await time(page)).toBe(paused);

  // Chapters jump to their scene and keep playing.
  await page.getByRole("list", { name: "Chapters" }).getByRole("button", { name: /Welcomed/ }).click();
  await expect.poll(() => time(page)).toBeGreaterThanOrEqual(30);
  await expect(page.getByRole("list", { name: "Chapters" }).getByRole("button", { name: /Welcomed/ })).toHaveAttribute("aria-current", "step");

  // The seek bar is keyboard accessible; at the end the film offers a replay.
  const bar = page.getByRole("slider", { name: "Seek" });
  await bar.focus();
  await page.keyboard.press("Home");
  await expect.poll(() => time(page)).toBeLessThan(2);
  await page.keyboard.press("End");
  await expect(page.getByRole("button", { name: "Watch again" })).toBeVisible();
  await page.getByRole("button", { name: "Watch again" }).click();
  await expect(page.getByRole("button", { name: "Pause" })).toBeVisible();
  expect(await time(page)).toBeLessThan(5);

  // Sound is opt-in.
  await expect(page.getByRole("button", { name: "Turn sound on" })).toBeVisible();
});

test("people who prefer reduced motion get the film as a storyboard", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  const board = page.getByTestId("film-storyboard");
  await expect(board).toBeVisible();
  await expect(board.getByRole("listitem")).toHaveCount(8);
  await expect(page.getByRole("link", { name: "Download the film (MP4)" })).toHaveAttribute("href", "/media/koin-story.mp4");
});

test("the rendered film and its poster are served", async ({ request, page }) => {
  const mp4 = await request.get("/media/koin-story.mp4");
  expect(mp4.status()).toBe(200);
  expect(mp4.headers()["content-type"]).toContain("video/mp4");
  expect((await request.get("/media/koin-story-poster.jpg")).status()).toBe(200);

  // The render route drives the same film deterministically, frame by frame.
  await page.goto("/film?render=1");
  await page.waitForFunction(() => !!window.__film);
  expect(await page.evaluate(() => window.__film!.duration)).toBe(82);
  await page.evaluate(() => window.__film!.seek(81));
  await expect(page.getByText("No one walks alone.").first()).toBeVisible();
});
