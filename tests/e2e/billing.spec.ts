import { createHmac } from "node:crypto";
import { createServer, type Server } from "node:http";
import { expect, test, type Page } from "@playwright/test";
import { db, login } from "./helpers";

/**
 * Pilot links and Paystack payments end to end, against a local mock of the
 * Paystack API (PAYSTACK_API_BASE in playwright.config.ts). The mock's hosted
 * "checkout" page pays immediately and sends the church back to KOIN.
 */
const PORT = Number(process.env.E2E_PORT ?? 3100);
const MOCK = `http://127.0.0.1:${PORT + 898}`;
type Tx = { reference: string; amount: number; currency: string; email: string; callback_url: string; status: string };
const txs = new Map<string, Tx>();
const charges: { reference: string; amount: number; authorization_code: string }[] = [];
let server: Server;

const success = (t: Pick<Tx, "reference" | "amount" | "currency" | "email">) => ({
  reference: t.reference,
  status: "success",
  amount: t.amount,
  currency: t.currency,
  channel: "card",
  gateway_response: "Approved",
  paid_at: new Date().toISOString(),
  authorization: { authorization_code: "AUTH_e2e_card", reusable: true, last4: "4081", exp_month: "12", exp_year: "2030", brand: "visa", bank: "TEST BANK", channel: "card" },
  customer: { email: t.email, customer_code: "CUS_e2e" },
});

test.beforeAll(async () => {
  server = createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      const url = new URL(req.url!, MOCK);
      const json = (data: unknown, status = 200) => {
        res.statusCode = status;
        res.setHeader("content-type", "application/json");
        res.end(JSON.stringify({ status: status < 400, message: status < 400 ? "ok" : "error", data }));
      };
      if (req.headers.authorization !== "Bearer sk_test_e2e") return json(null, 401);
      if (req.method === "POST" && url.pathname === "/transaction/initialize") {
        const b = JSON.parse(raw);
        txs.set(b.reference, { reference: b.reference, amount: b.amount, currency: b.currency, email: b.email, callback_url: b.callback_url, status: "pending" });
        return json({ authorization_url: `${MOCK}/checkout/${b.reference}`, reference: b.reference, access_code: `ac_${b.reference}` });
      }
      if (req.method === "GET" && url.pathname.startsWith("/transaction/verify/")) {
        const t = txs.get(decodeURIComponent(url.pathname.split("/").pop()!));
        if (!t) return json(null, 404);
        return json(t.status === "success" ? success(t) : { ...t, status: "abandoned" });
      }
      if (req.method === "POST" && url.pathname === "/transaction/charge_authorization") {
        const b = JSON.parse(raw);
        charges.push(b);
        return json(success({ reference: b.reference, amount: b.amount, currency: b.currency, email: b.email }));
      }
      json(null, 404);
    });
  });
  // The hosted checkout page (no API key): "pays" and redirects back.
  const api = server.listeners("request")[0] as (req: unknown, res: unknown) => void;
  server.removeAllListeners("request");
  server.on("request", (req, res) => {
    const m = req.url?.match(/^\/checkout\/([\w-]+)/);
    if (!m) return api(req, res);
    const t = txs.get(m[1]!)!;
    t.status = "success";
    res.statusCode = 302;
    res.setHeader("location", `${t.callback_url}?trxref=${t.reference}&reference=${t.reference}`);
    res.end();
  });
  await new Promise<void>((r) => server.listen(PORT + 898, "127.0.0.1", r));
});
test.afterAll(async () => {
  await new Promise<void>((r) => server.close(() => r()));
  await db((sql) => sql`delete from rate_limits where key like 'login:%' or key like 'signup:%' or key like 'create-org%'`);
});

const stamp = () => Date.now().toString().slice(-7);

async function signUpWithChurch(page: Page, church: string) {
  await page.getByLabel("Your name").fill("Pastor Pilot");
  await page.getByLabel("Work email").fill(`pilot.${stamp()}@example.test`);
  await page.getByLabel("Password").fill("Pilot-password-2026");
  await page.getByRole("button", { name: "Create account" }).click();
  await page.getByLabel("Church name").fill(church);
  await page.getByRole("button", { name: "Create workspace" }).click();
  await expect(page).toHaveURL(/\/setup\?step=3/);
  const slug = page.url().match(/\/w\/([^/?]+)/)![1]!;
  // Skip the rest of the setup wizard (covered by onboarding.spec.ts).
  await db((sql) => sql`update organizations set onboarding_completed_at = now() where slug = ${slug}`);
  return slug;
}

test("someone not on the KOIN team sees how to get access to pilot links, not a blank page", async ({ page }) => {
  await login(page, "john@gracecity.demo");
  await page.goto("/platform");
  await expect(page.getByTestId("platform-not-allowed")).toContainText("PLATFORM_ADMIN_EMAILS");
  await expect(page.getByRole("button", { name: "Create link" })).toHaveCount(0);
});

test("a pilot link gives a new church a free year on the Large church plan, and works only once", async ({ page, browser }) => {
  test.setTimeout(120_000);
  const label = `E2E Pilot ${stamp()}`;
  await login(page, "admin@gracecity.demo");
  await page.goto("/platform");
  await page.getByLabel("Church or group").fill(label);
  await page.getByRole("button", { name: "Create link" }).click();
  const card = page.getByRole("listitem").filter({ hasText: label });
  await expect(card.getByText("Ready to use")).toBeVisible();
  const link = await card.locator("code").innerText();
  expect(link).toMatch(/\/join\/PILOT-[A-Z0-9]{8}$/);

  // A pastor who has never used KOIN opens the link.
  const pastor = await (await browser.newContext()).newPage();
  await pastor.goto(link);
  await expect(pastor.getByRole("heading", { name: /one year of KOIN, free/ })).toBeVisible();
  await pastor.getByRole("button", { name: "Create your account" }).click();
  const slug = await signUpWithChurch(pastor, `${label} Church`);
  await pastor.goto(`/w/${slug}/admin/billing`);
  await expect(pastor.getByTestId("current-plan")).toHaveText("Large church plan");
  await expect(pastor.getByTestId("plan-status")).toContainText("Free until");
  const [s] = await db((sql) => sql`select s.status, s.source, s.current_period_end > now() + interval '360 days' as year from subscriptions s join organizations o on o.id = s.organization_id where o.slug = ${slug}`);
  expect(s).toMatchObject({ status: "trialing", source: "pilot", year: true });

  // The link is now used up.
  const someoneElse = await (await browser.newContext()).newPage();
  await someoneElse.goto(link);
  await expect(someoneElse.getByRole("heading", { name: "This link can't be used" })).toBeVisible();
  await page.reload();
  await expect(card.getByText(`${label} Church joined`)).toBeVisible();
});

test("a church pays with Paystack, the card renews automatically, and duplicate webhooks change nothing", async ({ page, request }) => {
  test.setTimeout(120_000);
  await page.goto("/signup");
  const slug = await signUpWithChurch(page, `Paying Church ${stamp()}`);
  await page.goto(`/w/${slug}/admin/billing?interval=month`);
  await expect(page.getByTestId("plan-starter")).toContainText("₦4,500");
  await expect(page.getByTestId("test-mode")).toContainText("no real money");
  // Paystack's pop-up script, faked: it records the access code and callbacks so the test can act as Paystack.
  await page.route("https://js.paystack.co/**", (route) =>
    route.fulfill({
      contentType: "application/javascript",
      body: "window.PaystackPop = function () {}; window.PaystackPop.prototype.resumeTransaction = function (code, cb) { window.__paystack = { code: code, cb: cb }; };",
    }),
  );
  await page.getByTestId("plan-starter").getByRole("link", { name: "Choose Starter" }).click();

  // KOIN's own checkout page.
  await expect(page).toHaveURL(/admin\/billing\/checkout\?plan=starter&interval=month/);
  await expect(page.getByRole("heading", { name: "KOIN Starter" })).toBeVisible();
  await expect(page.getByTestId("total")).toHaveText("₦4,500");
  await expect(page.getByTestId("what-happens")).toContainText("Starter starts as soon as you pay");
  await expect(page.getByTestId("test-mode")).toContainText("no real money");
  const opened = async () => {
    await page.waitForFunction(() => (window as unknown as { __paystack?: unknown }).__paystack);
    const code = await page.evaluate(() => (window as unknown as { __paystack: { code: string } }).__paystack.code);
    return code.replace(/^ac_/, "");
  };

  // Closing the pop-up charges nothing.
  await page.getByTestId("pay-button").click();
  await opened();
  await expect(page.getByTestId("pay-button")).toContainText("Complete payment in the Paystack window");
  await page.evaluate(() => (window as unknown as { __paystack: { cb: { onCancel: () => void } } }).__paystack.cb.onCancel());
  await expect(page.getByText("You closed the payment window, so nothing was charged")).toBeVisible();

  // Paying: Paystack (mocked) confirms and KOIN shows its own success screen.
  await page.evaluate(() => delete (window as unknown as { __paystack?: unknown }).__paystack);
  await page.getByTestId("pay-button").click();
  const reference = await opened();
  txs.get(reference)!.status = "success";
  await page.evaluate((r) => (window as unknown as { __paystack: { cb: { onSuccess: (t: unknown) => void } } }).__paystack.cb.onSuccess({ reference: r }), reference);
  await expect(page).toHaveURL(new RegExp(`/admin/billing/paid\\?reference=${reference}$`));
  const result = page.getByTestId("payment-result");
  await expect(result.getByRole("heading", { name: "Payment successful" })).toBeVisible();
  await expect(result).toContainText("visa ending 4081", { ignoreCase: true });
  await expect(result).toContainText("Your plan renews automatically");
  await result.getByRole("link", { name: "Back to billing" }).click();
  await expect(page.getByTestId("current-plan")).toHaveText("Starter plan");
  await expect(page.getByTestId("plan-status")).toContainText("Renews automatically");
  await expect(page.getByText("ending 4081")).toBeVisible();
  await expect(page.getByRole("cell", { name: "₦4,500", exact: true }).first()).toBeVisible();

  const periodEnd = async () =>
    (await db((sql) => sql`select s.current_period_end as e from subscriptions s join organizations o on o.id = s.organization_id where o.slug = ${slug}`))[0]!.e as Date;
  const firstEnd = await periodEnd();
  const [pay] = await db((sql) => sql`select p.reference, p.amount_minor from payments p join organizations o on o.id = p.organization_id where o.slug = ${slug} and p.status = 'success'`);

  // Paystack's webhook for the same payment: signed → accepted but not applied twice; unsigned → rejected.
  const body = JSON.stringify({ event: "charge.success", data: success({ reference: pay!.reference, amount: pay!.amount_minor, currency: "NGN", email: "x@example.test" }) });
  const sig = createHmac("sha512", "sk_test_e2e").update(body).digest("hex");
  const ok = await request.post("/api/webhooks/paystack", { data: body, headers: { "content-type": "application/json", "x-paystack-signature": sig } });
  expect(ok.status()).toBe(200);
  expect((await ok.json()).status).toBe("already");
  const forged = await request.post("/api/webhooks/paystack", { data: body, headers: { "content-type": "application/json", "x-paystack-signature": "0".repeat(128) } });
  expect(forged.status()).toBe(401);
  expect(await periodEnd()).toEqual(firstEnd);

  // The period ends: the daily job charges the saved card for another month.
  await db((sql) => sql`update subscriptions s set current_period_end = now() - interval '1 hour' from organizations o where o.id = s.organization_id and o.slug = ${slug}`);
  const cron = await request.get("/api/cron", { headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } });
  expect(cron.status()).toBe(200);
  expect(charges.some((c) => c.authorization_code === "AUTH_e2e_card" && c.amount === 450000)).toBe(true);
  const renewed = await periodEnd();
  expect(renewed.getTime() - Date.now()).toBeGreaterThan(27 * 86_400_000);
  await page.reload();
  await expect(page.getByRole("cell", { name: /renewal/ })).toBeVisible();

  // Turning off renewal keeps the plan until the period ends.
  await page.getByRole("button", { name: "Turn off automatic renewal" }).click();
  await expect(page.getByTestId("plan-status")).toContainText("then moves to Free");

  // If the pop-up can't load (blocked or offline), Paystack's full page is used and the church still lands on KOIN's result screen.
  await page.unroute("https://js.paystack.co/**");
  await page.route("https://js.paystack.co/**", (route) => route.abort());
  await page.goto(`/w/${slug}/admin/billing/checkout?plan=growth&interval=year`);
  await expect(page.getByTestId("what-happens")).toContainText("unused days of your Starter plan are added on");
  await page.getByTestId("pay-button").click();
  await expect(page).toHaveURL(/\/admin\/billing\/paid\?reference=koin_pay_/, { timeout: 20_000 });
  await expect(page.getByRole("heading", { name: "Payment successful" })).toBeVisible();
  await expect(page.getByTestId("payment-result")).toContainText("Growth · yearly");
});
