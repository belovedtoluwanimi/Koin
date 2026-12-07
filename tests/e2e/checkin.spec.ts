import { expect, test } from "@playwright/test";
import { db, login } from "./helpers";

const stamp = () => String(Date.now()).slice(-6);

test("self check-in: a leader opens a QR link; a member and a first-timer check in; closing stops it", async ({ page, browser }) => {
  const s = stamp();
  const memberPhone = `+234806${s}2`;
  const newPhone = `0807${s}3`;
  const occId = await db(async (sql) => {
    const [org] = await sql`select id, timezone from organizations where slug = 'grace-city'`;
    const [svc] = await sql`select id from services where organization_id = ${org!.id} order by created_at limit 1`;
    await sql`insert into people (organization_id, first_name, last_name, phone) values (${org!.id}, 'Kemi', ${`Door${s}`}, ${memberPhone})`;
    const today = sql`(now() at time zone ${org!.timezone})::date`;
    const [existing] = await sql`select id from service_occurrences where service_id = ${svc!.id} and date = ${today}`;
    if (existing) {
      await sql`update service_occurrences set checkin_until = null where id = ${existing.id}`;
      return existing.id as string;
    }
    const [o] = await sql`insert into service_occurrences (organization_id, service_id, date) values (${org!.id}, ${svc!.id}, ${today}) returning id`;
    return o!.id as string;
  });

  await login(page, "admin@gracecity.demo");
  await page.goto(`/w/grace-city/attendance/${occId}`);
  const card = page.getByTestId("checkin-open");
  await page.getByRole("button", { name: "Open self check-in" }).click();
  await expect(card).toBeVisible();
  await expect(page.getByRole("img", { name: "QR code for self check-in" })).toBeVisible();
  const url = await page.getByRole("textbox", { name: "Check-in link" }).inputValue();
  expect(url).toMatch(/\/c\/grace-city\/checkin\/[A-Za-z0-9_-]{24}$/);
  const path = new URL(url).pathname;

  // A visitor's phone: no login.
  const visitor = await browser.newPage();
  await visitor.goto(path);
  await expect(visitor.getByRole("heading", { name: /Good to see/ })).toBeVisible();
  await visitor.getByLabel("Your phone number").fill(memberPhone.replace("+234", "0"));
  await visitor.getByRole("button", { name: "Check in" }).click();
  await expect(visitor.getByRole("heading", { name: "Welcome, Kemi!" })).toBeVisible();

  // Someone new.
  await visitor.getByRole("button", { name: "Check in someone else" }).click();
  await visitor.getByLabel("Your phone number").fill(newPhone);
  await visitor.getByRole("button", { name: "Check in" }).click();
  await expect(visitor.getByText("First time at")).toBeVisible();
  await visitor.getByLabel("First name").fill("Zara");
  await visitor.getByLabel("Last name").fill(`New${s}`);
  await visitor.getByRole("button", { name: "Check me in" }).click();
  await expect(visitor.getByRole("heading", { name: "Welcome, Zara!" })).toBeVisible();

  const rows = await db(
    (sql) => sql`select p.first_name, p.status, a.recorded_by_id from attendance a join people p on p.id = a.person_id
                 where a.occurrence_id = ${occId} and p.last_name in (${`Door${s}`}, ${`New${s}`}) order by p.first_name`,
  );
  expect(rows.map((r) => [r.first_name, r.status, r.recorded_by_id])).toEqual([
    ["Kemi", "visitor", null],
    ["Zara", "visitor", null],
  ]);

  // The leader sees the count and closes check-in.
  await page.reload();
  await expect(card).toContainText("checked themselves in");
  await page.getByRole("button", { name: "Close check-in" }).click();
  await expect(page.getByRole("button", { name: "Open self check-in" })).toBeVisible();
  await visitor.goto(path);
  await expect(visitor.getByText("Check-in has closed")).toBeVisible();
  await visitor.close();
});
