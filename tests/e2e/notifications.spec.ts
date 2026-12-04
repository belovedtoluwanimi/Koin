import { expect, test } from "@playwright/test";
import { db, login } from "./helpers";

test.beforeEach(async () => {
  await db((sql) => sql`delete from rate_limits where key like 'login:%' or key like 'public%'`);
});

test("a new visitor from the connect card notifies the follow-up leaders, and the notification opens their profile", async ({ page, browser }) => {
  const first = `Tobi${Date.now().toString().slice(-6)}`;
  const guest = await browser.newContext();
  const g = await guest.newPage();
  await g.goto("/c/grace-city/connect");
  await g.waitForTimeout(3200); // the bot guard needs a human-speed submission
  await g.getByLabel("First name").fill(first);
  await g.getByLabel("Last name").fill("Guest");
  await g.getByLabel("Phone").fill(`+23481${Date.now().toString().slice(-8)}`);
  await g.getByRole("button", { name: /send|submit|connect/i }).click();
  await expect(g.getByText(`Thank you, ${first}.`)).toBeVisible();
  await guest.close();

  const rows = await db((sql) => sql`select u.email from notifications n join users u on u.id = n.user_id where n.type = 'visitor.new' and n.title = ${`New visitor: ${first} Guest`}`);
  expect(rows.length).toBeGreaterThan(0);

  await login(page, rows[0]!.email);
  await page.goto("/w/grace-city/notifications");
  await page.getByRole("button", { name: new RegExp(`New visitor: ${first} Guest`) }).click();
  await expect(page).toHaveURL(/\/w\/grace-city\/people\/[0-9a-f-]+$/);
  await expect(page.getByRole("heading", { name: `${first} Guest` })).toBeVisible();
});

test("a prayer request from the website notifies prayer leaders without revealing what it says", async ({ page, browser }) => {
  const secret = `Private E2E request ${Date.now()}`;
  const guest = await browser.newContext();
  const g = await guest.newPage();
  await g.goto("/c/grace-city/prayer");
  await g.waitForTimeout(3200);
  await g.getByLabel("Your prayer request").fill(secret);
  await g.getByLabel("This is urgent").check();
  await g.getByRole("button", { name: /send|submit|pray/i }).click();
  await expect(g.getByText(/Thank you/)).toBeVisible();
  await guest.close();

  const rows = await db(
    (sql) => sql`select u.email, n.title, n.body from notifications n join users u on u.id = n.user_id
      where n.type = 'prayer.new' and n.href = (select '/prayer?focus=' || id from prayer_requests where body = ${secret})`,
  );
  expect(rows.length).toBeGreaterThan(0);
  for (const r of rows) {
    expect(r.title).toBe("New urgent prayer request");
    expect(`${r.title} ${r.body}`).not.toContain(secret);
  }
  await login(page, rows[0]!.email);
  await page.goto("/w/grace-city/notifications");
  await expect(page.getByText("New urgent prayer request").first()).toBeVisible();
});

test("old WhatsApp-reply and birthday notifications open the right page", async ({ page }) => {
  await login(page, "admin@gracecity.demo");
  const [ids] = await db(
    (sql) => sql`select u.id as user_id, o.id as org_id, (select id from people where organization_id = o.id limit 1) as person_id
      from users u, organizations o where u.email = 'admin@gracecity.demo' and o.slug = 'grace-city'`,
  );
  await db(
    (sql) => sql`insert into notifications (organization_id, user_id, type, title, href) values
      (${ids!.org_id}, ${ids!.user_id}, 'system', 'E2E old reply link', ${`/w/grace-city/people/${ids!.person_id}`}),
      (${ids!.org_id}, ${ids!.user_id}, 'celebrations.today', 'E2E birthday link', '#celebrations')`,
  );
  await page.goto("/w/grace-city/notifications");
  await page.getByRole("button", { name: /E2E old reply link/ }).first().click();
  await expect(page).toHaveURL(new RegExp(`/w/grace-city/people/${ids!.person_id}$`));
  await page.goto("/w/grace-city/notifications");
  await page.getByRole("button", { name: /E2E birthday link/ }).first().click();
  await expect(page).toHaveURL(/\/w\/grace-city#celebrations$/);
});
