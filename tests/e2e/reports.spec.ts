import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { login } from "./helpers";

test("reports: choose dates, see breakdowns, download a section as CSV", async ({ page }) => {
  await login(page, "admin@gracecity.demo");
  await page.goto("/w/grace-city/reports?days=90");
  await expect(page.getByRole("heading", { name: "Reports", level: 1 })).toBeVisible();
  await expect(page.getByTestId("return-rate-definition")).toContainText("within four weeks of their first visit");

  const form = page.getByRole("form", { name: "Choose dates" });
  await form.getByLabel("From").fill("2026-01-01");
  await form.getByLabel("To").fill("2026-03-31");
  await form.getByRole("button", { name: "Show" }).click();
  await expect(page).toHaveURL(/from=2026-01-01&to=2026-03-31/);
  await expect(page.getByRole("link", { name: "Custom" })).toHaveAttribute("aria-current", "page");

  const breakdowns = page.getByRole("region", { name: "Breakdowns" });
  for (const title of ["Attendance by service", "Attendance by group", "Weekly group reports", "Follow-up outcomes", "Follow-up by worker", "Absence reviews"]) {
    await expect(breakdowns.getByText(title, { exact: true })).toBeVisible();
  }

  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: "Summary CSV" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe("grace-city-summary-2026-01-01-to-2026-03-31.csv");
  const text = await readFile((await file.path())!, "utf8");
  expect(text).toContain("Area,Measure,Value,Note");
  expect(text).toContain("Return rate (%)");

  const res = await page.request.get("/api/v1/orgs/grace-city/reports/export?section=nope");
  expect(res.status()).toBe(404);
});
