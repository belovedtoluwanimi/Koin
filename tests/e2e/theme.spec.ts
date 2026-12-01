import { expect, test } from "@playwright/test";
import { db, login } from "./helpers";

test("dark mode is a saved preference that follows the user to a new device", async ({ page, browser }) => {
  await db((sql) => sql`update users set theme = 'system' where email = 'samuel@gracecity.demo'`);
  await login(page, "samuel@gracecity.demo");
  await page.getByRole("button", { name: "Account menu" }).first().click();
  await page.getByRole("radio", { name: "Dark" }).click();
  await expect(page.locator("html")).toHaveClass(/\bdark\b/);
  await page.keyboard.press("Escape");
  await page.reload();
  await expect(page.locator("html")).toHaveClass(/\bdark\b/); // no flash: applied before paint from the cookie
  await expect.poll(() => db(async (sql) => (await sql`select theme from users where email = 'samuel@gracecity.demo'`)[0]!.theme)).toBe("dark");

  // A fresh browser (new device) picks the preference up from the account at sign-in.
  const other = await browser.newContext();
  const p2 = await other.newPage();
  await login(p2, "samuel@gracecity.demo");
  await expect(p2.locator("html")).toHaveClass(/\bdark\b/);
  // The whole site follows the preference — marketing pages included.
  await p2.goto("/");
  await expect(p2.locator("html")).toHaveClass(/\bdark\b/);
  await other.close();

  await page.goto("/w/grace-city/account");
  await page.getByRole("radio", { name: "Light" }).click();
  await expect(page.locator("html")).not.toHaveClass(/\bdark\b/);
});

test("signed-out visitors can switch the marketing site to dark, and it sticks", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("html")).not.toHaveClass(/\bdark\b/);
  await page.getByRole("button", { name: "Switch to dark mode" }).click();
  await expect(page.locator("html")).toHaveClass(/\bdark\b/);
  await page.goto("/pricing");
  await expect(page.locator("html")).toHaveClass(/\bdark\b/);
  await page.goto("/c/grace-city/connect");
  await expect(page.locator("html")).toHaveClass(/\bdark\b/);
  await page.getByRole("button", { name: "Switch to light mode" }).click();
  await expect(page.locator("html")).not.toHaveClass(/\bdark\b/);
});
