import { expect, test } from "@playwright/test";

/** A visitor switches the church's public pages to Yorùbá, and back to English. */
test("the public pages can be read in Yorùbá", async ({ page }) => {
  await page.goto("/c/grace-city");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");

  await page.getByTestId("language-picker").selectOption("yo");
  await expect(page.locator("html")).toHaveAttribute("lang", "yo");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Ẹ káàbọ̀ sí");
  await expect(page.getByText("Pín ìbéèrè àdúrà")).toBeVisible();

  // The choice is remembered on the next page.
  await page.goto("/c/grace-city/connect");
  await expect(page.getByTestId("language-picker")).toHaveValue("yo");

  await page.getByTestId("language-picker").selectOption("en");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page.getByLabel("First name")).toBeVisible();
});
