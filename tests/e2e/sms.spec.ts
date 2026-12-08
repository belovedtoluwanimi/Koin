import { createServer, type Server } from "node:http";
import { expect, test } from "@playwright/test";
import { db, login } from "./helpers";

const PORT = Number(process.env.E2E_PORT ?? 3100);
const MOCK_PORT = PORT + 898;
type Sent = { to: string; from: string; sms: string; channel: string };
let sent: Sent[] = [];
let server: Server;

// A stand-in for Termii: the balance check and the send endpoint.
test.beforeAll(async () => {
  server = createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      res.setHeader("content-type", "application/json");
      if (req.url?.startsWith("/api/get-balance")) return res.end(JSON.stringify({ user: "Grace", balance: 2500, currency: "NGN" }));
      sent.push(JSON.parse(raw) as Sent);
      res.end(JSON.stringify({ message_id: `tm-${Date.now()}`, message: "Successfully Sent" }));
    });
  });
  await new Promise<void>((r) => server.listen(MOCK_PORT, "127.0.0.1", r));
});
test.afterAll(() => new Promise<void>((r) => server.close(() => r())));

test("SMS: connect Termii, send a test, and message someone who agreed to SMS", async ({ page }) => {
  sent = [];
  const [org] = await db((sql) => sql`select o.id, s.plan_code from organizations o join subscriptions s on s.organization_id = o.id where o.slug = 'grace-city'`);
  const stamp = String(Date.now()).slice(-6);
  const [person] = await db(
    (sql) => sql`insert into people (organization_id, first_name, last_name, phone, status) values (${org!.id}, 'Texty', ${`E2E ${stamp}`}, '0803 555 7788', 'member') returning id`,
  );
  try {
    await db((sql) => sql`update subscriptions set plan_code = 'growth' where organization_id = ${org!.id}`);
    await login(page, "admin@gracecity.demo");
    await page.goto("/w/grace-city/admin/integrations#sms");
    const card = page.locator("#sms");
    await card.getByLabel("Termii API key").fill("TL-e2e-key-0123456789");
    await card.getByLabel("Sender ID").fill("GraceCity");
    await card.getByRole("button", { name: "Verify & connect SMS" }).click();
    await expect(card.getByText("Connected", { exact: true })).toBeVisible();
    await expect(card).toContainText("balance when connected: NGN 2,500");

    await card.getByLabel("Send a test to").fill("+234 803 000 1111");
    await card.getByRole("button", { name: "Send test SMS" }).click();
    await expect(card.getByText("Test SMS sent to +2348030001111.")).toBeVisible();
    expect(sent.at(-1)).toMatchObject({ to: "2348030001111", from: "GraceCity", channel: "generic" });

    // They agree to SMS on their profile, then get one.
    await page.goto(`/w/grace-city/people/${person!.id}`);
    await page.getByRole("button", { name: "Edit" }).click();
    await page.getByRole("dialog").getByLabel("Happy to receive SMS").check();
    await page.getByRole("dialog").getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByRole("dialog")).toBeHidden();
    await page.getByLabel("Channel").selectOption("sms");
    await page.getByLabel("Message").fill("Hi {{first_name}}, see you on Sunday.");
    await page.getByRole("button", { name: "Send", exact: true }).click();
    await expect.poll(() => sent.find((s) => s.to === "2348035557788")?.sms, { timeout: 20_000 }).toBe("Hi Texty, see you on Sunday.");
  } finally {
    await db((sql) => sql`delete from people where id = ${person!.id}`);
    await db((sql) => sql`delete from integrations where organization_id = ${org!.id} and provider = 'sms'`);
    await db((sql) => sql`update subscriptions set plan_code = ${org!.plan_code} where organization_id = ${org!.id}`);
  }
});
