import { createServer, type Server } from "node:http";
import { expect, test } from "@playwright/test";
import { db, login } from "./helpers";

/** The member app, signing in by SMS against a local stand-in for Termii (TERMII_API_BASE). */
const PORT = Number(process.env.E2E_PORT ?? 3100);
let sms: { to: string; sms: string }[] = [];
let server: Server;

test.beforeAll(async () => {
  server = createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      res.setHeader("content-type", "application/json");
      if (req.url?.startsWith("/api/get-balance")) return res.end(JSON.stringify({ balance: 900, currency: "NGN" }));
      sms.push(JSON.parse(raw));
      res.end(JSON.stringify({ message_id: `tm-${Date.now()}`, message: "Successfully Sent" }));
    });
  });
  await new Promise<void>((r) => server.listen(PORT + 897, "127.0.0.1", r));
});
test.afterAll(() => new Promise<void>((r) => server.close(() => r())));

test("member app: sign in with a code, see news and events, pray, ask for a profile change the team approves", async ({ page }) => {
  sms = [];
  const [org] = await db((sql) => sql`select o.id, s.plan_code from organizations o join subscriptions s on s.organization_id = o.id where o.slug = 'grace-city'`);
  const stamp = String(Date.now()).slice(-6);
  const phone = `0803 77${stamp.slice(0, 2)} ${stamp.slice(2)}`;
  const [person] = await db(
    (sql) => sql`insert into people (organization_id, first_name, last_name, phone, city, status) values (${org!.id}, 'Memba', ${`E2E${stamp}`}, ${phone}, 'Ikeja', 'member') returning id`,
  );
  const [news] = await db((sql) => sql`insert into announcements (organization_id, title, body, is_public) values (${org!.id}, ${`Harvest ${stamp}`}, 'Bring a friend this Sunday', true) returning id`);
  const [hidden] = await db((sql) => sql`insert into announcements (organization_id, title, body, is_public) values (${org!.id}, ${`Staff only ${stamp}`}, 'Team meeting', false) returning id`);
  const [event] = await db(
    (sql) => sql`insert into events (organization_id, title, starts_at, is_public, registration_open) values (${org!.id}, ${`Picnic ${stamp}`}, now() + interval '10 days', true, true) returning id`,
  );
  const [fund] = await db((sql) => sql`select id from funds where organization_id = ${org!.id} order by position limit 1`);
  await db((sql) => sql`insert into donations (organization_id, person_id, fund_id, amount_minor, received_at) values (${org!.id}, ${person!.id}, ${fund!.id}, 750000, current_date)`);
  try {
    // The church sends sign-in codes by SMS.
    await db((sql) => sql`update subscriptions set plan_code = 'growth' where organization_id = ${org!.id}`);
    await db((sql) => sql`update organization_settings set member_app_enabled = true where organization_id = ${org!.id}`);
    await login(page, "admin@gracecity.demo");
    await page.goto("/w/grace-city/admin/integrations#sms");
    const card = page.locator("#sms");
    if (await card.getByLabel("Termii API key").isVisible()) {
      await card.getByLabel("Termii API key").fill("TL-e2e-key-0123456789");
      await card.getByLabel("Sender ID").fill("GraceCity");
      await card.getByRole("button", { name: "Verify & connect SMS" }).click();
      await expect(card.getByText("Connected", { exact: true })).toBeVisible();
    }

    // From the church's page to the member app.
    await page.goto("/c/grace-city");
    await page.getByRole("link", { name: "Sign in to the member app" }).click();
    await expect(page).toHaveURL(/\/m\/grace-city\/login$/);
    await page.getByLabel("Email or phone number").fill(phone);
    await page.getByRole("button", { name: "Send me a code" }).click();
    await expect(page.getByLabel("Your code")).toBeVisible();
    await expect.poll(() => sms.length, { timeout: 15_000 }).toBe(1);
    const code = sms[0]!.sms.match(/\b(\d{6})\b/)![1]!;
    await page.getByLabel("Your code").fill(code);
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.getByRole("heading", { name: "Hello, Memba." })).toBeVisible();

    // Only news sent to members.
    await expect(page.getByText(`Harvest ${stamp}`)).toBeVisible();
    await page.getByRole("link", { name: "News", exact: true }).click();
    await expect(page.getByText(`Harvest ${stamp}`)).toBeVisible();
    await expect(page.getByText(`Staff only ${stamp}`)).toHaveCount(0);

    // Register for an event.
    await page.getByRole("link", { name: "Events", exact: true }).first().click();
    const ev = page.getByRole("listitem").filter({ hasText: `Picnic ${stamp}` });
    await ev.getByLabel("Guests with you").selectOption("1");
    await ev.getByRole("button", { name: "Register" }).click();
    await expect(ev.getByText("You're registered (+1)")).toBeVisible();

    // Pray.
    await page.getByRole("link", { name: "Prayer", exact: true }).first().click();
    await page.getByLabel("How can we pray for you?").fill(`Travel mercies ${stamp}`);
    await page.getByRole("button", { name: "Send prayer request" }).click();
    await expect(page.getByText(`Travel mercies ${stamp}`)).toBeVisible();

    // Giving.
    await page.goto("/m/grace-city/giving");
    await expect(page.getByTestId("giving-total")).toContainText("7,500");

    // Ask for a change; the team approves it.
    await page.getByRole("link", { name: "Me", exact: true }).click();
    await page.getByRole("button", { name: "Update my details" }).click();
    await page.getByLabel("City").fill("Lekki");
    await page.getByRole("button", { name: "Send changes" }).click();
    await expect(page.getByTestId("pending-changes")).toContainText("City → Lekki");

    await page.goto("/w/grace-city/people");
    await page.getByRole("link", { name: /Profile changes/ }).click();
    const req = page.getByLabel(`Changes from Memba E2E${stamp}`);
    await req.getByRole("button", { name: "Approve" }).click();
    await expect(req).toBeHidden();
    const [after] = await db((sql) => sql`select city from people where id = ${person!.id}`);
    expect(after!.city).toBe("Lekki");

    // Signing out ends the member session.
    await page.goto("/m/grace-city/me");
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page).toHaveURL(/\/m\/grace-city\/login$/);
    await page.goto("/m/grace-city/events");
    await expect(page).toHaveURL(/\/m\/grace-city\/login$/);
  } finally {
    await db((sql) => sql`delete from donations where person_id = ${person!.id}`);
    await db((sql) => sql`delete from prayer_requests where person_id = ${person!.id}`);
    await db((sql) => sql`delete from messages where person_id = ${person!.id}`);
    await db((sql) => sql`delete from people where id = ${person!.id}`);
    await db((sql) => sql`delete from announcements where id in (${news!.id}, ${hidden!.id})`);
    await db((sql) => sql`delete from events where id = ${event!.id}`);
    await db((sql) => sql`delete from integrations where organization_id = ${org!.id} and provider = 'sms'`);
    await db((sql) => sql`update subscriptions set plan_code = ${org!.plan_code} where organization_id = ${org!.id}`);
  }
});
