import { expect, test } from "@playwright/test";
import { db, login, personId } from "./helpers";

// These specs sign in several times; reset the login throttle so later spec files aren't locked out.
test.afterAll(() => db((sql) => sql`delete from rate_limits`));

async function latestOccurrence() {
  const [r] = await db(
    (sql) => sql`select so.id from service_occurrences so join organizations o on o.id = so.organization_id where o.slug = 'grace-city' order by so.date desc limit 1`,
  );
  return r!.id as string;
}

test("dashboard shows the church at a glance and this week's celebrations", async ({ page }) => {
  await login(page, "admin@gracecity.demo");
  await expect(page.getByRole("heading", { name: "Church at a glance" })).toBeVisible();
  await expect(page.getByRole("link", { name: /Sunday attendance/ })).toHaveAttribute("href", "/w/grace-city/attendance");
  await expect(page.getByRole("link", { name: /Giving this month/ })).toBeVisible();
  const card = page.locator("#celebrations");
  await expect(card.getByRole("heading", { name: "Celebrations this week" })).toBeVisible();
  const wa = card.getByRole("link", { name: /a WhatsApp greeting/ }).first();
  await expect(wa).toHaveAttribute("href", /^https:\/\/wa\.me\/234\d+\?text=/);
});

test("roll-call: search, mark present and undo", async ({ page }) => {
  await login(page, "john@gracecity.demo");
  await page.goto(`/w/grace-city/attendance/${await latestOccurrence()}`);
  const pid = await personId("Lydia", "Mwangi");
  await db((sql) => sql`delete from attendance where person_id = ${pid} and occurrence_id = ${page.url().split("/").pop()!}`);
  await page.reload();
  await page.getByLabel("Find a person").fill("Lydia Mwangi");
  const btn = page.getByRole("list", { name: "Search results" }).getByRole("button", { name: /^Lydia Mwangi/ }).first();
  await expect(btn).toHaveAttribute("aria-pressed", "false");
  await btn.click();
  // Marking clears the search so the next arrival can be found; the person tops the "Marked present" list.
  await expect(page.getByLabel("Find a person")).toHaveValue("");
  const marked = page.getByRole("list", { name: "Marked present" }).getByRole("button").first();
  await expect(marked).toHaveAccessibleName(/^Lydia Mwangi, present/);
  await expect.poll(async () => (await db((sql) => sql`select count(*)::int as n from attendance where person_id = ${pid} and occurrence_id is not null and date = (select max(date) from service_occurrences so join organizations o on o.id = so.organization_id where o.slug = 'grace-city')`))[0]!.n).toBe(1);
  await marked.click();
  await expect(page.getByRole("list", { name: "Marked present" }).getByRole("button", { name: /^Lydia Mwangi/ })).toHaveCount(0);
});

test("households: create one from a profile and add a family member", async ({ page }) => {
  const rows = await db(
    (sql) => sql`select p.id, p.first_name, p.last_name from people p join organizations o on o.id = p.organization_id
      where o.slug = 'grace-city' and p.deleted_at is null and not exists (select 1 from household_members m where m.person_id = p.id)
      order by p.created_at limit 2`,
  );
  const [head, kid] = rows as unknown as { id: string; first_name: string; last_name: string }[];
  await login(page, "admin@gracecity.demo");
  await page.goto(`/w/grace-city/people/${head!.id}`);
  await page.getByRole("button", { name: "Create household" }).click();
  await page.getByLabel("Household name").fill(`E2E ${head!.last_name} Home`);
  await page.getByRole("dialog").getByRole("button", { name: /create/i }).click();
  await expect(page.getByRole("status").filter({ hasText: "Household created." })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("heading", { name: `E2E ${head!.last_name} Home` })).toBeVisible();

  await page.getByRole("button", { name: "Add household member" }).click();
  await page.getByLabel("Who lives here?").fill(`${kid!.first_name} ${kid!.last_name}`);
  await page.getByRole("listbox").getByRole("option").first().click();
  await page.getByRole("dialog").getByRole("button", { name: "Add to household" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Added 1 person to the household." }).first()).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("combobox", { name: `${kid!.first_name} ${kid!.last_name}'s role` })).toHaveValue("child");
});

test("missed recent Sundays list is reachable from attendance", async ({ page }) => {
  await login(page, "admin@gracecity.demo");
  await page.goto("/w/grace-city/attendance");
  await page.getByRole("link", { name: "Missed recent Sundays" }).click();
  await expect(page).toHaveURL(/view=absent/);
});

test("public event registration creates a visitor and shows on the event", async ({ page, browser }) => {
  const [ev] = await db((sql) => sql`select e.id, e.title from events e join organizations o on o.id = e.organization_id where o.slug = 'grace-city' and e.is_public and e.starts_at > now() order by e.starts_at limit 1`);
  const first = `Ife${Date.now().toString().slice(-6)}`;
  const guest = await browser.newContext();
  const g = await guest.newPage();
  await g.goto("/c/grace-city/events");
  await g.getByRole("link", { name: new RegExp(ev!.title as string) }).first().click();
  await expect(g).toHaveURL(new RegExp(`/c/grace-city/events/${ev!.id}`));
  await g.waitForTimeout(3200); // the bot guard needs a human-speed submission
  await g.getByLabel("First name").fill(first);
  await g.getByLabel("Last name").fill("Guest");
  await g.getByLabel("Phone (WhatsApp)").fill(`080${Date.now().toString().slice(-8)}`);
  await g.getByRole("button", { name: "Register" }).click();
  await expect(g.getByText(`You're registered, ${first}!`)).toBeVisible();
  await guest.close();

  const [row] = await db((sql) => sql`select f.source from people p join follow_ups f on f.person_id = p.id where p.first_name = ${first}`);
  expect(row?.source).toBe("event");

  await login(page, "admin@gracecity.demo");
  await page.goto(`/w/grace-city/events/${ev!.id}`);
  await expect(page.getByText(`${first} Guest`)).toBeVisible();
});

test("giving: finance records a gift; a pastor can't see giving", async ({ page, browser }) => {
  await login(page, "bisi@gracecity.demo");
  await page.goto("/w/grace-city/giving");
  await page.getByRole("button", { name: "Record gift" }).click();
  await page.getByLabel("Amount").fill("12,345");
  await page.getByLabel("Note").fill("E2E gift");
  await page.getByRole("dialog").getByRole("button", { name: "Record gift" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Gift recorded." })).toBeVisible();
  await page.keyboard.press("Escape");
  await page.reload();
  await expect(page.getByText("₦12,345").first()).toBeVisible();

  const ctx = await browser.newContext();
  const p2 = await ctx.newPage();
  await login(p2, "david@gracecity.demo");
  await expect(p2.getByRole("link", { name: "Giving" })).toHaveCount(0);
  await p2.goto("/w/grace-city/giving");
  await expect(p2.getByText("You don't have access to giving records")).toBeVisible();
  const res = await p2.request.get("/api/v1/orgs/grace-city/giving/export");
  expect(res.status()).toBe(403);
  await ctx.close();
});
