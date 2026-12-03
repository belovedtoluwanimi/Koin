import { expect, test, type Page } from "@playwright/test";
import { db, login } from "./helpers";

test.afterAll(async () => {
  await db((sql) => sql`delete from rate_limits where key like 'login:%'`);
});

/** The number shown with a dashboard or report label. */
async function figure(page: Page, label: string) {
  const text = await page.getByText(label, { exact: true }).first().locator("xpath=..").locator(".tabular").first().innerText();
  return Number(text.replace(/[^\d]/g, "") || 0);
}

test("someone added on the People tab shows up on the overview and in reports", async ({ page }) => {
  await login(page, "admin@gracecity.demo");
  const base = "/w/grace-city";

  // Look at both pages first, so a stale client-side copy would be caught.
  await page.goto(`${base}/reports`);
  const reportAdded = await figure(page, "People added (30d)");
  const reportTotal = await figure(page, "In the directory");
  const reportVisitors = await figure(page, "Visitors (30d)");
  await page.goto(base);
  const newPeople = await figure(page, "New people this month");
  const firstTimers = await figure(page, "First-timers this month");
  const newVisitors = await figure(page, "New visitors");

  await page.getByRole("link", { name: "People", exact: true }).first().click();
  await page.getByRole("button", { name: "Add person" }).first().click();
  const first = `Count${Date.now().toString().slice(-6)}`;
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("First name").fill(first);
  await dialog.getByLabel("Last name").fill("Visitor");
  await dialog.getByRole("button", { name: "Add person" }).click();
  await expect(page.getByRole("heading", { name: `${first} Visitor` })).toBeVisible();

  // A visitor added here starts the follow-up journey, dated today.
  const [row] = await db(
    (sql) => sql`select p.first_visit_at is not null as dated, (select count(*)::int from follow_ups f where f.person_id = p.id) as journeys from people p where p.first_name = ${first}`,
  );
  expect(row).toMatchObject({ dated: true, journeys: 1 });

  await page.getByRole("link", { name: "Overview", exact: true }).first().click();
  await expect.poll(() => figure(page, "New people this month")).toBe(newPeople + 1);
  expect(await figure(page, "First-timers this month")).toBe(firstTimers + 1);
  expect(await figure(page, "New visitors")).toBe(newVisitors + 1);

  await page.getByRole("link", { name: "Reports", exact: true }).first().click();
  await expect.poll(() => figure(page, "People added (30d)")).toBe(reportAdded + 1);
  expect(await figure(page, "In the directory")).toBe(reportTotal + 1);
  expect(await figure(page, "Visitors (30d)")).toBe(reportVisitors + 1);
});
