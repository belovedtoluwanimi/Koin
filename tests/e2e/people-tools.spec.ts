import { expect, test } from "@playwright/test";
import { db, login } from "./helpers";

const stamp = () => String(Date.now()).slice(-6);

test("people tools: filter, bulk-tag, archive and restore, and a duplicate warning that leads to a merge", async ({ page }) => {
  await login(page, "admin@gracecity.demo");
  const tag = `bulk${stamp()}`;
  const last = `Tools${stamp()}`;
  const phone = `+234809${stamp()}1`;
  await db(async (sql) => {
    const [org] = await sql`select id from organizations where slug = 'grace-city'`;
    await sql`insert into people (organization_id, first_name, last_name, gender, phone) values
      (${org!.id}, 'Alpha', ${last}, 'female', ${phone}), (${org!.id}, 'Beta', ${last}, 'female', null)`;
  });

  // Filter, tick both, tag them.
  await page.goto(`/w/grace-city/people?q=${last}`);
  await page.getByText("More filters").click();
  await page.getByRole("form", { name: "More filters" }).getByLabel("Gender").selectOption("female");
  await page.getByRole("form", { name: "More filters" }).getByRole("button", { name: "Show" }).click();
  await expect(page).toHaveURL(/gender=female/);
  await page.getByRole("checkbox", { name: "Select everyone on this page" }).check();
  const bar = page.getByRole("form", { name: "Change selected people" });
  await expect(bar).toContainText("2 selected");
  await bar.getByLabel("Tag").fill(tag);
  await bar.getByRole("button", { name: "Apply" }).click();
  await expect(page.getByText("Updated 2 people.")).toBeVisible();
  const tagged = await db((sql) => sql`select count(*)::int as n from people where last_name = ${last} and ${tag} = any(tags)`);
  expect(tagged[0]!.n).toBe(2);

  // Archive Beta, then restore from the Archived tab.
  await page.getByRole("checkbox", { name: `Select Beta ${last}` }).check();
  await bar.getByLabel("Change").selectOption("archive");
  page.once("dialog", (d) => d.accept());
  await bar.getByRole("button", { name: "Apply" }).click();
  await expect(page.getByText("Archived 1 person.")).toBeVisible();
  await page.goto(`/w/grace-city/people?view=archived&q=${last}`);
  await page.getByRole("button", { name: `Restore Beta ${last}` }).first().click();
  await expect(page.getByText(`Beta is back in the directory.`)).toBeVisible();

  // Adding Alpha again by hand warns first.
  await page.goto("/w/grace-city/people");
  await page.getByRole("button", { name: "Add person" }).first().click();
  const dialog = page.getByRole("dialog");
  const other = `Other${stamp()}`;
  await dialog.getByLabel("First name").fill("Alfa");
  await dialog.getByLabel("Last name").fill(other);
  await dialog.getByLabel("Phone").fill(phone.replace("+234", "0"));
  await dialog.getByRole("button", { name: "Add person" }).click();
  await expect(dialog.getByTestId("possible-duplicates")).toContainText(`Alpha ${last}`);
  await dialog.getByLabel("This is a different person. Add them anyway.").check();
  await dialog.getByRole("button", { name: "Add person" }).click();
  await expect(page.getByRole("heading", { name: `Alfa ${other}` })).toBeVisible();

  // The profile offers the merge.
  await page.getByTestId("possible-duplicates").getByRole("link", { name: "Compare and merge" }).click();
  await expect(page.getByRole("heading", { name: "Merge duplicate records" })).toBeVisible();
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Merge records" }).click();
  await expect(page.getByText("Merged. Everything from the duplicate record is now here.")).toBeVisible();
});
