import { expect, test } from "@playwright/test";
import { login } from "./helpers";

test("the home page offers the dashboard to people who are signed in, and sign-up to everyone else", async ({ page }) => {
  await page.goto("/");
  const nav = page.getByRole("banner");
  await expect(nav.getByRole("link", { name: "Sign in" })).toBeVisible();
  await expect(page.getByRole("link", { name: /Register your church/ }).first()).toBeVisible();

  await login(page, "john@gracecity.demo");
  await page.goto("/");
  await expect(nav.getByRole("link", { name: "Go to your dashboard" })).toBeVisible();
  await expect(nav.getByRole("link", { name: "Sign in" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: /Register your church/ })).toHaveCount(0);
  const [tab] = await Promise.all([page.context().waitForEvent("page"), page.getByRole("link", { name: /Go to your dashboard/ }).first().click()]);
  await expect(tab).toHaveURL(/\/w\/[^/]+/);
});
