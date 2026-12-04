import { expect, test } from "@playwright/test";
import { db, login } from "./helpers";

test.beforeEach(async () => {
  await db((sql) => sql`delete from rate_limits where key like 'login:%' or key like 'public%'`);
});

test("a visitor can share a birthday without the year, and the team sees it on their profile", async ({ page, browser }) => {
  const first = `Ada${Date.now().toString().slice(-6)}`;
  const guest = await browser.newContext();
  const g = await guest.newPage();
  await g.goto("/c/grace-city/connect");
  await g.waitForTimeout(3200); // the bot guard needs a human-speed submission
  await g.getByLabel("First name").fill(first);
  await g.getByLabel("Last name").fill("Visitor");
  await g.getByLabel("Phone").fill(`+23481${Date.now().toString().slice(-8)}`);

  // Half a date is caught before sending.
  await g.getByLabel("Birthday: day").selectOption("14");
  await expect(g.getByText("Choose both the day and the month.")).toBeVisible();
  await g.getByLabel("Birthday: month").selectOption({ label: "March" });
  await g.getByLabel("Gender").selectOption("female");
  await expect(g.getByLabel("Wedding anniversary: day")).toHaveCount(0);
  await g.getByLabel("Marital status").selectOption("married");
  await g.getByLabel("Wedding anniversary: day").selectOption("2");
  await g.getByLabel("Wedding anniversary: month").selectOption({ label: "June" });
  await g.getByLabel("Wedding anniversary: year (optional)").fill("2015");
  await g.getByLabel("Area you live in").fill("Lekki");
  await g.getByLabel("Home address").fill("12 Admiralty Way");
  await g.getByRole("button", { name: "Send my connect card" }).click();
  await expect(g.getByText(`Thank you, ${first}.`)).toBeVisible();
  await guest.close();

  const [row] = await db((sql) => sql`select id, date_of_birth::text as dob, wedding_anniversary::text as wa, gender, marital_status, city, address from people where first_name = ${first}`);
  expect(row).toMatchObject({ dob: "0004-03-14", wa: "2015-06-02", gender: "female", marital_status: "married", city: "Lekki", address: "12 Admiralty Way" });

  await login(page, "admin@gracecity.demo");
  await page.goto(`/w/grace-city/people/${row!.id}`);
  await expect(page.getByText("14 March", { exact: true })).toBeVisible();
  await expect(page.getByText("2 June 2015", { exact: true })).toBeVisible();
  await expect(page.getByText("12 Admiralty Way")).toBeVisible();

  // The team's edit form shows the same date with the year left blank.
  await page.getByRole("button", { name: /^Edit/ }).first().click();
  await expect(page.getByLabel("Date of birth: day")).toHaveValue("14");
  await expect(page.getByLabel("Date of birth: month")).toHaveValue("3");
  await expect(page.getByLabel("Date of birth: year (optional)")).toHaveValue("");
});
