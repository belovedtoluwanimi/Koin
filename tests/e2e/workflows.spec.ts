import { expect, test } from "@playwright/test";
import { db, login } from "./helpers";

test("public connect card → visitor journey → officer completes follow-up", async ({ page, browser }) => {
  const first = `Kemi${Date.now().toString().slice(-6)}`;
  // A guest fills in the church's QR connect card.
  const guest = await browser.newContext();
  const g = await guest.newPage();
  await g.goto("/c/grace-city/connect?src=qr");
  await g.waitForTimeout(3200); // human-speed submission (bot guard requires > 3s)
  await g.getByLabel("First name").fill(first);
  await g.getByLabel("Last name").fill("Visitor");
  await g.getByLabel("Phone").fill(`+23480${Date.now().toString().slice(-8)}`);
  await g.getByRole("button", { name: /send|submit|connect/i }).click();
  await expect(g.getByText(`Thank you, ${first}.`)).toBeVisible();
  await guest.close();

  const [row] = await db((sql) => sql`select f.assigned_to_id, f.source, p.id from follow_ups f join people p on p.id = f.person_id where p.first_name = ${first}`);
  expect(row?.source).toBe("qr");
  expect(row?.assigned_to_id).toBeTruthy();
  const [assignee] = await db((sql) => sql`select email from users where id = ${row!.assigned_to_id}`);

  await login(page, assignee!.email);
  await page.goto(`/w/grace-city/people/${row!.id}`);
  await expect(page.getByRole("heading", { name: `${first} Visitor` })).toBeVisible();
  await page.getByRole("button", { name: "Complete" }).first().click();
  await page.getByLabel("What happened?").selectOption("reached");
  await page.getByLabel("Notes").fill("Lovely call — she'll be back Sunday");
  await page.getByRole("button", { name: "Save outcome" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Follow-up completed. Thank you" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("combobox", { name: "Change journey stage" })).toHaveValue(await page.getByRole("option", { name: "Contact required" }).getAttribute("value") ?? "");
  await expect(page.getByText("Follow-up completed — Welcome call: Spoke with them")).toBeVisible();
});

test("care case: open → private note → resolve", async ({ page }) => {
  await login(page, "david@gracecity.demo");
  await page.goto("/w/grace-city/care/new");
  await page.getByLabel("Who is this for?").fill("Sarah");
  await page.getByRole("listbox").getByRole("option").first().click();
  await page.getByLabel("What's going on?").fill("E2E support case");
  await page.getByLabel("First note").fill("E2E private detail");
  await page.getByRole("button", { name: "Open care case" }).click();
  await expect(page.getByRole("heading", { name: "E2E support case" })).toBeVisible();
  await expect(page.getByText("E2E private detail")).toBeVisible();
  await page.getByRole("button", { name: "Resolve" }).click();
  await page.getByLabel("How was this resolved?").fill("Supported well");
  await page.getByRole("button", { name: "Resolve case" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Case resolved." })).toBeVisible();
  await expect(page.getByRole("button", { name: "Reopen" })).toBeVisible();
});

test("prayer: create → I prayed → answered", async ({ page }) => {
  await login(page, "david@gracecity.demo");
  await page.goto("/w/grace-city/prayer");
  await page.getByRole("button", { name: "New request" }).click();
  const body = `E2E prayer ${Date.now()}`;
  await page.getByRole("textbox", { name: "Prayer request" }).fill(body);
  await page.getByRole("button", { name: "Add request" }).click();
  await expect(page.getByText("Prayer request added.")).toBeVisible();
  await page.keyboard.press("Escape");
  const card = page.locator("article", { hasText: body });
  await card.getByRole("button", { name: "I prayed" }).click();
  await expect(card.getByRole("button", { name: "Prayed" })).toBeVisible();
  await card.getByRole("button", { name: "More actions" }).click();
  await page.getByRole("menuitem", { name: "Mark answered" }).click();
  await page.getByLabel("Testimony").fill("God provided!");
  await page.getByRole("button", { name: "Mark as answered" }).click();
  await expect(page.getByRole("status").filter({ hasText: "marked as answered" })).toBeVisible();
});

test("global search finds people the user can access", async ({ page }) => {
  await login(page, "admin@gracecity.demo");
  await page.keyboard.press("Control+k");
  await page.getByRole("combobox", { name: "Search" }).fill("Sarah Johnson");
  await expect(page.getByRole("option").filter({ hasText: "Sarah Johnson" }).first()).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/people\//);
});
