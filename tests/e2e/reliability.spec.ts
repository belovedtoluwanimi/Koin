import { createHmac } from "node:crypto";
import { expect, test } from "@playwright/test";
import { db, login } from "./helpers";

test("the frequent job endpoint needs the cron secret and only delivers due work", async ({ request }) => {
  expect((await request.get("/api/cron/jobs")).status()).toBe(401);
  expect((await request.get("/api/cron/jobs", { headers: { authorization: "Bearer wrong-secret-wrong-secret" } })).status()).toBe(401);
  const ok = await request.get("/api/cron/jobs", { headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } });
  expect(ok.ok()).toBe(true);
  const body = await ok.json();
  expect(body).toMatchObject({ ok: true, recovered: { retried: expect.any(Number), failed: expect.any(Number) }, processed: expect.any(Number) });
  expect(body).not.toHaveProperty("billing");
});

test("an unknown address shows a helpful 404 page", async ({ page }) => {
  const res = await page.goto("/this-page-does-not-exist");
  expect(res?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "We couldn't find that page." })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Suggested pages" }).getByRole("link", { name: "User guide" })).toBeVisible();
});

test("email unsubscribe: a signed link asks first, then unsubscribes, and can be undone", async ({ page }) => {
  const email = `unsub-${Date.now()}@example.test`;
  const id = await db(async (sql) => {
    const [org] = await sql`select id from organizations where slug = 'grace-city'`;
    const [p] = await sql`insert into people (organization_id, first_name, last_name, email, status) values (${org!.id}, 'Unsub', 'Test', ${email}, 'member') returning id`;
    return p!.id as string;
  });
  const key = createHmac("sha256", process.env.ENCRYPTION_KEY!).update("koin:email-unsubscribe:v1").digest("hex");
  const token = `${id}.${createHmac("sha256", key).update(id).digest("base64url").slice(0, 32)}`;

  await page.goto(`/unsubscribe/${id}.forged-signature`);
  await expect(page.getByRole("heading", { name: "This link doesn't work" })).toBeVisible();

  await page.goto(`/unsubscribe/${token}`);
  await expect(page.getByRole("heading", { name: "Stop emails from your church?" })).toBeVisible();
  // Opening the link alone (as mail scanners do) changes nothing.
  expect((await db((sql) => sql`select email_opt_out_at from people where id = ${id}`))[0]!.email_opt_out_at).toBeNull();
  await page.getByRole("button", { name: "Unsubscribe" }).click();
  await expect(page.getByRole("heading", { name: "You're unsubscribed" })).toBeVisible();
  expect((await db((sql) => sql`select email_opt_out_at from people where id = ${id}`))[0]!.email_opt_out_at).not.toBeNull();
  await page.getByRole("button", { name: "Receive emails again" }).click();
  await expect(page.getByRole("heading", { name: "You'll receive emails again" })).toBeVisible();
  expect((await db((sql) => sql`select email_opt_out_at from people where id = ${id}`))[0]!.email_opt_out_at).toBeNull();
  await db((sql) => sql`delete from people where id = ${id}`);
});

test("journey stages: each stage can say what reaching it means, and the choice is saved", async ({ page }) => {
  await login(page, "admin@gracecity.demo");
  await page.goto("/w/grace-city/admin/organization");
  const contacted = page.getByLabel("What reaching stage 3 means");
  await expect(contacted).toHaveValue("contacted");
  await expect(page.getByLabel("What reaching stage 5 means")).toHaveValue("returned");
  // Moving "came back" to stage 4 takes it off stage 5.
  await page.getByLabel("What reaching stage 4 means").selectOption("returned");
  await expect(page.getByLabel("What reaching stage 5 means")).toHaveValue("");
  await page.getByRole("button", { name: "Save journey" }).click();
  await expect(page.getByText("Journey stages saved.").first()).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("What reaching stage 4 means")).toHaveValue("returned");
  // Put it back for other tests.
  await page.getByLabel("What reaching stage 5 means").selectOption("returned");
  await page.getByRole("button", { name: "Save journey" }).click();
  await expect(page.getByText("Journey stages saved.").first()).toBeVisible();
});

test("a follow-up can be cancelled with a reason that lands on the timeline", async ({ page }) => {
  await login(page, "admin@gracecity.demo");
  const phone = `0803 ${String(Date.now()).slice(-7)}`;
  await page.goto("/w/grace-city/people");
  await page.getByRole("button", { name: "Add person" }).first().click();
  await page.getByLabel("First name").fill("Cancel");
  await page.getByLabel("Last name").fill("Me");
  await page.getByRole("dialog").locator('input[name="phone"]').fill(phone);
  await page.getByRole("button", { name: "Add person" }).last().click();
  await page.waitForURL(/\/w\/grace-city\/people\/[0-9a-f-]{36}$/);
  const id = page.url().split("/").at(-1)!;
  await db(async (sql) => {
    const [p] = await sql`select organization_id as org from people where id = ${id}`;
    let [fu] = await sql`select id from follow_ups where person_id = ${id} and status = 'active'`;
    if (!fu) {
      [fu] = await sql`insert into follow_ups (organization_id, person_id, stage_id, visit_date)
        select ${p!.org}, ${id}, id, current_date from follow_up_stages where organization_id = ${p!.org} order by position limit 1 returning id`;
    }
    await sql`insert into follow_up_tasks (organization_id, follow_up_id, person_id, title, method, due_at) values (${p!.org}, ${fu!.id}, ${id}, 'Check-in call', 'call', now() + interval '1 day')`;
  });
  await page.reload();
  await page.getByRole("listitem").filter({ hasText: "Check-in call" }).getByRole("button", { name: "Cancel follow-up with Cancel" }).click();
  await page.getByLabel("Why is it no longer needed?").fill("Already visited by the pastor");
  await page.getByRole("button", { name: "Cancel follow-up" }).click();
  await expect(page.getByText("Follow-up cancelled.").first()).toBeVisible();
  await page.reload();
  await expect(page.getByText("Follow-up cancelled — Check-in call: Already visited by the pastor")).toBeVisible();
});

test("call list: one person at a time with the church's script; recording no answer queues a retry", async ({ page }) => {
  await login(page, "admin@gracecity.demo");
  // A church script for the first stage.
  await page.goto("/w/grace-city/admin/organization");
  const first = page.getByLabel(/^Script for/).first();
  await first.fill("Hello {{first_name}}, thank you for visiting!");
  await page.getByRole("button", { name: "Save call scripts" }).click();
  await expect(page.getByText("Call scripts saved.").first()).toBeVisible();

  const name = `Caller${String(Date.now()).slice(-6)}`;
  const id = await db(async (sql) => {
    const [org] = await sql`select id from organizations where slug = 'grace-city'`;
    const [me] = await sql`select id from users where email = 'admin@gracecity.demo'`;
    // Clear anything else due for the admin so this person is first.
    await sql`update follow_up_tasks set due_at = now() + interval '30 days' where assigned_to_id = ${me!.id} and status = 'pending'`;
    const [p] = await sql`insert into people (organization_id, first_name, last_name, phone, status) values (${org!.id}, ${name}, 'Queue', '+234 803 000 1234', 'visitor') returning id`;
    const [stage] = await sql`select id from follow_up_stages where organization_id = ${org!.id} order by position limit 1`;
    const [f] = await sql`insert into follow_ups (organization_id, person_id, stage_id, visit_date, assigned_to_id) values (${org!.id}, ${p!.id}, ${stage!.id}, current_date, ${me!.id}) returning id`;
    await sql`insert into follow_up_tasks (organization_id, follow_up_id, person_id, title, method, due_at, assigned_to_id) values (${org!.id}, ${f!.id}, ${p!.id}, 'Welcome call', 'call', now() - interval '1 hour', ${me!.id})`;
    return p!.id as string;
  });

  await page.goto("/w/grace-city/follow-up");
  await page.getByRole("link", { name: "Call list" }).click();
  const card = page.getByLabel("Now calling");
  await expect(card.getByRole("heading", { name: `${name} Queue` })).toBeVisible();
  await expect(card.getByRole("link", { name: `Call ${name} Queue` })).toHaveAttribute("href", "tel:+234 803 000 1234");
  await expect(card.getByText(`Hello ${name}, thank you for visiting!`)).toBeVisible();

  await card.getByLabel("What happened?").selectOption("no_answer");
  await expect(card.getByLabel("Try again")).toHaveValue("1");
  await expect(card.getByLabel("Move their journey to the next stage")).toHaveCount(0);
  await card.getByRole("button", { name: "Save and next" }).click();
  await expect(page.getByText("Saved. The next try is on your list.").first()).toBeVisible();

  const rows = await db((sql) => sql`select title, status, result from follow_up_tasks where person_id = ${id} order by created_at`);
  expect(rows.map((r) => [r.title, r.status, r.result])).toEqual([
    ["Welcome call", "completed", "no_answer"],
    ["Try again", "pending", null],
  ]);
  await page.goto(`/w/grace-city/people/${id}`);
  await expect(page.getByText("Follow-up completed — Welcome call: No answer")).toBeVisible();
  await db((sql) => sql`delete from people where id = ${id}`);
});

test("follow-up leaders see the team report and the escalated tab", async ({ page }) => {
  await login(page, "admin@gracecity.demo");
  await page.goto("/w/grace-city/follow-up");
  const tabs = page.getByRole("navigation", { name: "Follow-up view" });
  await tabs.getByRole("link", { name: "Team", exact: true }).click();
  await expect(page.getByRole("columnheader", { name: "How they went" })).toBeVisible();
  await tabs.getByRole("link", { name: "Escalated" }).click();
  await expect(page).toHaveURL(/scope=escalated/);
});
