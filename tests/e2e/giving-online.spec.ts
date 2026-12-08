import { createServer, type Server } from "node:http";
import { expect, test } from "@playwright/test";
import { db, login } from "./helpers";

/**
 * Online giving into the church's own Paystack, against a local mock of the Paystack API
 * (PAYSTACK_API_BASE in playwright.config.ts). The mock's checkout page "pays" and sends the giver back.
 */
const PORT = Number(process.env.E2E_PORT ?? 3100);
const MOCK = `http://127.0.0.1:${PORT + 898}`;
const CHURCH_KEY = "sk_test_churche2e0123456789";
const txs = new Map<string, { amount: number; currency: string; callback: string; paid: boolean }>();
let server: Server;

test.beforeAll(async () => {
  server = createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      const url = new URL(req.url!, MOCK);
      if (url.pathname.startsWith("/checkout/")) {
        const ref = url.pathname.split("/").pop()!;
        const t = txs.get(ref)!;
        t.paid = true;
        res.writeHead(302, { location: `${t.callback}?trxref=${ref}&reference=${ref}` });
        return res.end();
      }
      const json = (data: unknown, status = 200) => {
        res.writeHead(status, { "content-type": "application/json" });
        res.end(JSON.stringify({ status: status < 400, message: status < 400 ? "ok" : "Invalid key", data }));
      };
      if (req.headers.authorization !== `Bearer ${CHURCH_KEY}`) return json(null, 401);
      if (url.pathname === "/balance") return json([{ currency: "NGN", balance: 4_200_000 }]);
      if (url.pathname === "/transaction/initialize") {
        const b = JSON.parse(raw);
        txs.set(b.reference, { amount: b.amount, currency: b.currency, callback: b.callback_url, paid: false });
        return json({ authorization_url: `${MOCK}/checkout/${b.reference}`, reference: b.reference });
      }
      if (url.pathname.startsWith("/transaction/verify/")) {
        const ref = decodeURIComponent(url.pathname.split("/").pop()!);
        const t = txs.get(ref);
        if (!t) return json(null, 404);
        return json({ reference: ref, status: t.paid ? "success" : "ongoing", amount: t.amount, currency: t.currency, paid_at: new Date().toISOString() });
      }
      json(null, 404);
    });
  });
  await new Promise<void>((r) => server.listen(PORT + 898, "127.0.0.1", r));
});
test.afterAll(() => new Promise<void>((r) => server.close(() => r())));

test("online giving: connect Paystack, give on the public page, see it in Giving and on the statement", async ({ page }) => {
  const [org] = await db((sql) => sql`select o.id, s.plan_code from organizations o join subscriptions s on s.organization_id = o.id where o.slug = 'grace-city'`);
  const stamp = String(Date.now()).slice(-6);
  const email = `giver${stamp}@example.test`;
  const [person] = await db(
    (sql) => sql`insert into people (organization_id, first_name, last_name, email, status) values (${org!.id}, 'Generous', ${`E2E ${stamp}`}, ${email}, 'member') returning id`,
  );
  try {
    await db((sql) => sql`update subscriptions set plan_code = 'growth' where organization_id = ${org!.id}`);
    await login(page, "admin@gracecity.demo");
    await page.goto("/w/grace-city/admin/integrations#giving");
    const card = page.locator("#giving");
    await card.getByLabel("Paystack secret key").fill(CHURCH_KEY);
    await card.getByRole("button", { name: "Verify & connect Paystack" }).click();
    await expect(card.getByText("Connected (test mode)")).toBeVisible();
    await expect(card).toContainText("NGN 42,000");
    await expect(card).toContainText(`/api/webhooks/giving/${org!.id}`);

    // The public page: the landing page links to it.
    await page.goto("/c/grace-city");
    await page.getByRole("link", { name: /Give/ }).click();
    await expect(page.getByText("Test mode: no real money")).toBeVisible();
    await page.getByLabel("Giving to").selectOption({ label: "Tithe" });
    await page.getByRole("button", { name: "₦5,000" }).click();
    await page.getByLabel("Your name").fill(`Generous E2E ${stamp}`);
    await page.getByLabel("Email").fill(email);
    await page.getByRole("button", { name: "Continue to payment" }).click();
    await expect(page.getByRole("heading", { name: "Thank you, Generous." })).toBeVisible();
    await expect(page.getByText(/Your gift of ₦5,000(\.00)? to Tithe/)).toBeVisible();

    // Recorded once, against the matching person.
    const gifts = await db((sql) => sql`select person_id, method, amount_minor from donations where organization_id = ${org!.id} and person_id = ${person!.id}`);
    expect(gifts).toEqual([{ person_id: person!.id, method: "online", amount_minor: "500000" }]);
    await page.reload();
    await expect(page.getByRole("heading", { name: "Thank you, Generous." })).toBeVisible();
    expect(await db((sql) => sql`select 1 from donations where person_id = ${person!.id}`)).toHaveLength(1);

    // Their profile links to the yearly statement.
    await page.goto(`/w/grace-city/people/${person!.id}`);
    await page.getByRole("link", { name: "Statement" }).click();
    await expect(page.getByTestId("statement-total")).toContainText("5,000");
    await expect(page.getByRole("cell", { name: "Online (Paystack)" })).toBeVisible();
  } finally {
    await db((sql) => sql`delete from online_gifts where organization_id = ${org!.id} and email = ${email}`);
    await db((sql) => sql`delete from donations where person_id = ${person!.id}`);
    await db((sql) => sql`delete from people where id = ${person!.id}`);
    await db((sql) => sql`delete from integrations where organization_id = ${org!.id} and provider = 'paystack'`);
    await db((sql) => sql`update subscriptions set plan_code = ${org!.plan_code} where organization_id = ${org!.id}`);
  }
});
