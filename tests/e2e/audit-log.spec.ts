import { expect, test } from "@playwright/test";
import { login } from "./helpers";

test("an administrator filters the audit log and downloads what's shown", async ({ page }) => {
  await login(page, "admin@gracecity.demo");
  await page.goto("/w/grace-city/admin/audit");
  await expect(page.getByTestId("audit-entry").first()).toBeVisible();
  const filters = page.getByTestId("audit-filters");

  // Filter to role changes (the seeded log has one, by the owner).
  await filters.getByLabel("What").selectOption({ label: "Sign-ins and accounts" });
  await filters.getByLabel("Search").fill("role");
  await filters.getByRole("button", { name: "Filter" }).click();
  await page.waitForURL(/kind=user/);
  await expect(page.getByTestId("audit-entry").first()).toContainText(/role/i);
  for (const text of await page.getByTestId("audit-entry").allTextContents()) expect(text).toMatch(/role/i);

  // The download carries the same filters, and is itself recorded.
  const href = await page.getByTestId("audit-export").getAttribute("href");
  expect(href).toContain("kind=user");
  const res = await page.request.get(href!);
  expect(res.status()).toBe(200);
  const csv = await res.text();
  expect(csv.split("\n")[0]).toBe("When (Africa/Lagos),Who,Email,What,Kind,Action,IP address");
  expect(csv).toMatch(/role/i);

  await page.getByRole("link", { name: "Clear" }).click();
  await page.waitForURL(/\/admin\/audit$/);
  await expect(page.getByTestId("audit-entry").first()).toContainText("Exported the audit log");

  // Nothing matches → a clear message.
  await filters.getByLabel("Search").fill("no entry would ever say this");
  await filters.getByRole("button", { name: "Filter" }).click();
  await expect(page.getByText("Nothing matches these filters")).toBeVisible();
});
