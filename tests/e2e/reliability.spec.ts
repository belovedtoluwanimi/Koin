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
