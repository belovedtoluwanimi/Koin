import { expect, test } from "@playwright/test";
import { db, login, PASSWORD } from "./helpers";

const stamp = () => `${Date.now()}`.slice(-8);

test.beforeEach(async () => {
  await db((sql) => sql`delete from rate_limits where key like 'login:%' or key like 'signup:%' or key like 'create-org%'`);
});

test("an owner deletes a church: it closes at once, can be restored, and is erased after the grace period (payments kept)", async ({ page, browser, request }) => {
  test.setTimeout(150_000);
  const s = stamp();
  const owner = `owner.${s}@example.test`;
  const church = `Bethel Chapel ${s}`;
  await page.goto("/signup");
  await page.getByLabel("Your name").fill("Pastor Owner");
  await page.getByLabel("Work email").fill(owner);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Create account" }).click();
  await page.getByLabel("Church name").fill(church);
  await page.getByRole("button", { name: "Create workspace" }).click();
  await expect(page).toHaveURL(/\/setup\?step=3/);
  const slug = page.url().match(/\/w\/([^/?]+)/)![1]!;
  const worker = `pastor.${s}@example.test`;
  const orgId = await db(async (sql) => {
    await sql`update organizations set onboarding_completed_at = now() where slug = ${slug}`;
    await sql`update users set email_verified_at = now() where email = ${owner}`;
    const [{ org }] = await sql`select id as org from organizations where slug = ${slug}`;
    const [{ hash }] = await sql`select password_hash as hash from users where email = ${owner}`;
    const [u] = await sql`insert into users (name, email, password_hash, email_verified_at) values ('Ada Admin', ${worker}, ${hash}, now()) returning id`;
    // A pastor who can manage church settings, but isn't the owner.
    await sql`insert into organization_memberships (organization_id, user_id, role_id, granted_permissions) select ${org}, ${u!.id}, id, '{organization.manage}' from roles where organization_id = ${org} and system_key = 'pastor'`;
    await sql`insert into people (organization_id, first_name, last_name, phone, status) values (${org}, 'Ngozi', 'Member', '+2348031119001', 'member'), (${org}, 'Tunde', 'Regular', '+2348031119002', 'regular')`;
    // A paid plan with a saved card, and its payment record.
    await sql`update subscriptions set plan_code = 'starter', status = 'active', source = 'paid', interval = 'month', price_paid_minor = 450000, current_period_end = now() + interval '20 days', encrypted_authorization = 'x', card = '{"brand":"visa","last4":"4081","expMonth":"12","expYear":"2030"}' where organization_id = ${org}`;
    await sql`insert into payments (organization_id, reference, kind, plan_code, interval, amount_minor, currency, status, paid_at) values (${org}, ${`koin_pay_del${s}`}, 'checkout', 'starter', 'month', 450000, 'NGN', 'success', now())`;
    return org as string;
  });

  // An administrator who isn't the owner can't delete the church.
  const other = await (await browser.newContext()).newPage();
  await login(other, worker);
  await other.goto(`/w/${slug}/admin/organization`);
  await expect(other.getByTestId("danger-zone")).toContainText("Only the church's owner can delete it.");
  await expect(other.getByRole("link", { name: "Delete church…" })).toHaveCount(0);
  await other.goto(`/w/${slug}/admin/delete`);
  await expect(other.getByTestId("owner-only")).toBeVisible();

  // The owner: Church settings → Danger zone → Delete church.
  await page.goto(`/w/${slug}/admin/organization`);
  await page.getByRole("link", { name: "Delete church…" }).click();
  await expect(page.getByRole("heading", { name: `Delete ${church}` }).first()).toBeVisible();
  await expect(page.getByTestId("erase-summary")).toContainText("2 people");
  await expect(page.getByTestId("erase-summary")).toContainText("We keep only your payment records (1)");
  await page.getByLabel("Why are you leaving?").selectOption("merging");
  await page.getByLabel(`Type “${church}” to confirm`).fill("Wrong Church");
  await page.getByLabel("Your password").fill(PASSWORD);
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: `Delete ${church}` }).click();
  await expect(page.getByText("Doesn't match your church's name")).toBeVisible();
  await page.getByLabel(`Type “${church}” to confirm`).fill(church.toUpperCase());
  await page.getByLabel("Your password").fill("not-my-password");
  await page.getByRole("button", { name: `Delete ${church}` }).click();
  await expect(page.getByText("Incorrect password")).toBeVisible();
  await page.getByLabel("Your password").fill(PASSWORD);
  await page.getByRole("button", { name: `Delete ${church}` }).click();

  // Closed now, erased in 30 days; billing stopped.
  await expect(page).toHaveURL(new RegExp(`/w/${slug}/deleting$`));
  await expect(page.getByTestId("deletion-notice")).toContainText(`${church} is closed`);
  await expect(page.getByTestId("deletion-notice")).toContainText("in 30 days");
  const [o] = await db((sql) => sql`select deletion_scheduled_for > now() + interval '29 days' as later, deletion_reason from organizations where id = ${orgId}`);
  expect(o).toMatchObject({ later: true, deletion_reason: "We're merging with another church" });
  const [sub] = await db((sql) => sql`select cancel_at_period_end, encrypted_authorization, card from subscriptions where organization_id = ${orgId}`);
  expect(sub).toMatchObject({ cancel_at_period_end: true, encrypted_authorization: null, card: null });

  // Every page leads to the notice; changes are refused; public pages are gone; downloads still work.
  await page.goto(`/w/${slug}/people`);
  await expect(page).toHaveURL(new RegExp(`/w/${slug}/deleting$`));
  const exported = await page.request.get(`/api/v1/orgs/${slug}/people/export`);
  expect(exported.status()).toBe(200);
  expect(await exported.text()).toContain("Ngozi");
  expect((await request.get(`/c/${slug}`)).status()).toBe(404);
  await other.goto(`/w/${slug}`);
  await expect(other.getByTestId("deletion-notice")).toContainText("The church's owner has asked for it to be deleted");
  await expect(other.getByRole("button", { name: /Cancel deletion/ })).toHaveCount(0);

  // The owner changes their mind: everything is back.
  await page.goto(`/w/${slug}/deleting`);
  await page.getByRole("button", { name: "Cancel deletion and restore the church" }).click();
  await expect(page).toHaveURL(new RegExp(`/w/${slug}\\?restored=1$`));
  await page.goto(`/w/${slug}/people`);
  await expect(page.getByText("Ngozi").first()).toBeVisible();
  expect((await request.get(`/c/${slug}`)).status()).toBe(200);

  // Deleted again; 3 days before, the owner is reminded; when the day comes, it's erased.
  await page.goto(`/w/${slug}/admin/delete`);
  await page.getByLabel(`Type “${church}” to confirm`).fill(church);
  await page.getByLabel("Your password").fill(PASSWORD);
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: `Delete ${church}` }).click();
  await expect(page).toHaveURL(new RegExp(`/w/${slug}/deleting$`));
  const cron = async () => {
    const r = await request.get("/api/cron", { headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } });
    expect(r.status()).toBe(200);
  };
  await db((sql) => sql`update organizations set deletion_scheduled_for = now() + interval '2 days' where id = ${orgId}`);
  await cron();
  const [r] = await db((sql) => sql`select deletion_reminder_sent_at is not null as reminded, deleted_at from organizations where id = ${orgId}`);
  expect(r).toMatchObject({ reminded: true, deleted_at: null });

  await db((sql) => sql`update organizations set deletion_scheduled_for = now() - interval '1 minute' where id = ${orgId}`);
  await cron();
  const [gone] = await db(
    (sql) => sql`select o.slug, o.deleted_at is not null as deleted, o.name,
      (select count(*)::int from people where organization_id = o.id) as people,
      (select count(*)::int from organization_memberships where organization_id = o.id) as team,
      (select count(*)::int from roles where organization_id = o.id) as roles,
      (select count(*)::int from subscriptions where organization_id = o.id) as subs,
      (select count(*)::int from payments where organization_id = o.id) as payments
      from organizations o where o.id = ${orgId}`,
  );
  expect(gone).toMatchObject({ deleted: true, name: church, people: 0, team: 0, roles: 0, subs: 0, payments: 1 });
  expect(gone!.slug).not.toBe(slug);

  // The old address leads nowhere, and the owner can still sign in.
  await page.goto(`/w/${slug}`);
  await expect(page.getByText(/could not be found|not found|couldn't find/i).first()).toBeVisible();
  const [u] = await db((sql) => sql`select count(*)::int as n from users where email = ${owner}`);
  expect(u!.n).toBe(1);
});
