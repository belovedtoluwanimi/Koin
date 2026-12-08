import { createHmac } from "node:crypto";
import { createServer, type Server } from "node:http";
import { expect, test, type Page } from "@playwright/test";
import { submitNewPerson } from "./helpers";

/**
 * WhatsApp end to end against a local mock of Meta's Graph API (the app's
 * WHATSAPP_API_BASE points here, see playwright.config.ts).
 */
const PORT = Number(process.env.E2E_PORT ?? 3100);
const MOCK_PORT = PORT + 899;
const PHONE_ID = "109876543210987";
type Sent = { to: string; type: string; text?: { body: string }; template?: { name: string; components?: { parameters: { text: string }[] }[] } };
let sent: Sent[] = [];
let server: Server;
let seq = 0;
// Unique per run, so message ids never collide with earlier runs in the same database.
const RUN = Date.now().toString(36);

test.beforeAll(async () => {
  server = createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      res.setHeader("content-type", "application/json");
      if (req.method === "GET") return res.end(JSON.stringify({ display_phone_number: "+234 800 000 0000", verified_name: "Grace City Church" }));
      const body = JSON.parse(raw) as Sent;
      sent.push(body);
      // Numbers ending in 9999 are "outside the 24-hour window" for free text.
      if (body.type === "text" && body.to.endsWith("9999")) {
        res.statusCode = 400;
        return res.end(JSON.stringify({ error: { code: 131047, message: "Re-engagement message" } }));
      }
      res.end(JSON.stringify({ messages: [{ id: `wamid.e2e${RUN}-${++seq}` }] }));
    });
  });
  await new Promise<void>((r) => server.listen(MOCK_PORT, "127.0.0.1", r));
});
test.afterAll(() => new Promise<void>((r) => server.close(() => r())));

async function signIn(page: Page, email: string) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill("koin-demo-2026");
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL(/\/w\//);
}

async function addPerson(page: Page, slug: string, first: string, phone: string, optIn = true) {
  await page.goto(`/w/${slug}/people`);
  await page.getByRole("button", { name: "Add person" }).first().click();
  await page.getByLabel("First name").fill(first);
  await page.getByLabel("Last name").fill("Okafor");
  await page.getByRole("dialog").locator('input[name="phone"]').fill(phone);
  if (optIn) await page.getByRole("dialog").getByLabel("Happy to receive WhatsApp messages").check();
  await submitNewPerson(page);
  await page.waitForURL(new RegExp(`/w/${slug}/people/[0-9a-f-]{36}$`));
}

function sign(body: string) {
  return `sha256=${createHmac("sha256", "e2e-app-secret").update(body).digest("hex")}`;
}

test("without WhatsApp Business: Open in WhatsApp uses the person's real international number and is recorded", async ({ page }) => {
  await signIn(page, "admin@hopechapel.demo");
  const slug = page.url().match(/\/w\/([^/?]+)/)![1]!;
  await addPerson(page, slug, "Adaeze", "0803 555 1234");
  await page.getByLabel("Message").fill("Hi {{first_name}}, we loved having you at {{church_name}}!");
  const popup = page.waitForEvent("popup");
  await page.getByRole("button", { name: "Open in WhatsApp" }).click();
  const wa = await popup;
  // Hope Chapel is in Ghana: 0803… becomes +233 803…; the message is personalised.
  expect(decodeURIComponent(wa.url())).toMatch(/wa\.me\/2338035551234|api\.whatsapp\.com\/send.*phone=2338035551234/);
  expect(decodeURIComponent(wa.url().replace(/\+/g, " "))).toContain("Hi Adaeze, we loved having you at Hope Chapel!");
  await wa.close();
  await expect(page.getByText(/saved to Adaeze's history/)).toBeVisible();
  await page.goto(`/w/${slug}/messages`);
  await expect(page.getByText(/from their own WhatsApp/).first()).toBeVisible();
});

test("WhatsApp Business: connect, test, send automatically with template fallback, receive replies and failures", async ({ page, request }) => {
  test.setTimeout(90_000);
  sent = [];
  await signIn(page, "admin@gracecity.demo");
  await page.goto("/w/grace-city/admin/integrations");
  // Wait for the page (it streams in) before checking whether an earlier run left WhatsApp connected.
  const disconnect = page.getByRole("button", { name: "Disconnect", exact: true });
  const connect = page.getByRole("button", { name: "Verify & connect", exact: true });
  await expect(disconnect.or(connect).first()).toBeVisible();
  if (await disconnect.isVisible()) {
    await disconnect.click();
    await page.getByRole("button", { name: "Disconnect" }).last().click();
    await expect(page.getByRole("button", { name: "Verify & connect", exact: true })).toBeVisible();
  }
  await page.getByLabel("Phone number ID").fill(PHONE_ID);
  await page.getByLabel("Permanent access token").fill("EAAG-e2e-test-token-0123456789");
  await page.getByLabel("Approved template name").fill("church_message");
  await page.getByRole("button", { name: "Verify & connect", exact: true }).click();
  await expect(page.getByText("Automatic sending on")).toBeVisible();
  await expect(page.getByText("+234 800 000 0000")).toBeVisible();

  // Test message: uses the approved template, number normalised.
  await page.getByLabel("Send a test to").fill("0803 111 2222");
  await page.getByRole("button", { name: "Send test message" }).click();
  await expect(page.getByText(/Test message sent to \+2348031112222/)).toBeVisible();
  expect(sent.at(-1)).toMatchObject({ to: "2348031112222", type: "template", template: { name: "church_message" } });

  // Automatic send to a local-format number.
  await addPerson(page, "grace-city", "Chidi", "0803 222 3333");
  const personUrl = page.url();
  await page.getByLabel("Message").fill("Hello {{first_name}}, see you on Sunday!");
  await page.getByRole("button", { name: "Send automatically" }).click();
  // (Adding a visitor also sends the church's automatic welcome, so look for this message among those sent.)
  await expect
    .poll(() => sent.some((s) => s.type === "text" && s.to === "2348032223333" && s.text?.body === "Hello Chidi, see you on Sunday!"), { timeout: 15_000 })
    .toBe(true);

  // Outside the 24h window → re-sent inside the approved template automatically.
  await addPerson(page, "grace-city", "Ngozi", "0803 444 9999");
  await page.getByLabel("Message").fill("We miss you, {{first_name}}!");
  await page.getByRole("button", { name: "Send automatically" }).click();
  await expect
    .poll(() => sent.some((s) => s.type === "template" && s.to === "2348034449999" && s.template?.components?.[0]?.parameters[0]?.text === "We miss you, Ngozi!"), { timeout: 15_000 })
    .toBe(true);

  // A reply arrives through the (signed) webhook and lands on Chidi's profile.
  const replyText = `Amen, I'll be there! (${Date.now()})`;
  const reply = JSON.stringify({
    entry: [{ changes: [{ value: { metadata: { phone_number_id: PHONE_ID }, contacts: [{ wa_id: "2348032223333", profile: { name: "Chidi" } }], messages: [{ id: `wamid.reply.${Date.now()}`, from: "2348032223333", type: "text", text: { body: replyText } }] } }] }],
  });
  expect((await request.post("/api/webhooks/whatsapp", { data: reply, headers: { "content-type": "application/json", "x-hub-signature-256": "sha256=bad" } })).status()).toBe(401);
  expect((await request.post("/api/webhooks/whatsapp", { data: reply, headers: { "content-type": "application/json", "x-hub-signature-256": sign(reply) } })).ok()).toBe(true);
  // Meta retries: the same message must not be stored twice.
  await request.post("/api/webhooks/whatsapp", { data: reply, headers: { "content-type": "application/json", "x-hub-signature-256": sign(reply) } });
  await page.goto(personUrl);
  await expect(page.getByText(replyText)).toHaveCount(1);
  await page.goto("/w/grace-city/messages");
  await expect(page.getByText("Amen, I'll be there!").first()).toBeVisible();

  // A failed delivery status shows a plain-language reason.
  const failedId = `wamid.e2e${RUN}-${seq}`;
  const status = JSON.stringify({ entry: [{ changes: [{ value: { metadata: { phone_number_id: PHONE_ID }, statuses: [{ id: failedId, status: "failed", errors: [{ code: 131026 }] }] } }] }] });
  await request.post("/api/webhooks/whatsapp", { data: status, headers: { "content-type": "application/json", "x-hub-signature-256": sign(status) } });
  await page.reload();
  await expect(page.getByText(/may not be on WhatsApp/).first()).toBeVisible();

  // A broadcast to a group goes out automatically through the Cloud API.
  const before = sent.length;
  await page.goto("/w/grace-city/messages/broadcasts/new");
  await page.getByLabel("Broadcast name").fill("Home group reminder");
  await page.getByLabel("Group").selectOption({ index: 1 });
  await page.getByLabel("Message").fill("Hi {{first_name}}, home group is on tonight!");
  await expect(page.getByTestId("recipient-count")).not.toHaveText("0");
  await page.getByRole("button", { name: /^Send to/ }).click();
  await page.waitForURL(/\/messages\/broadcasts\/[0-9a-f-]{36}$/);
  await expect.poll(() => sent.length - before, { timeout: 20_000 }).toBeGreaterThan(0);
  expect(sent.at(-1)?.text?.body).toMatch(/^Hi \S+, home group is on tonight!$/);

  // Consent: someone who hasn't agreed to WhatsApp can't be messaged automatically.
  await addPerson(page, "grace-city", "Bisi", `0803 ${String(Date.now()).slice(-7)}`, false);
  await expect(page.getByTestId("consent-warning")).toContainText("hasn't agreed to receive messages on WhatsApp");
  await expect(page.getByRole("button", { name: "Send automatically" })).toBeDisabled();

  // Chidi replies STOP: no more automatic WhatsApp, a confirmation goes back, and only START undoes it.
  const stop = JSON.stringify({
    entry: [{ changes: [{ value: { metadata: { phone_number_id: PHONE_ID }, messages: [{ id: `wamid.stop.${Date.now()}`, from: "2348032223333", type: "text", text: { body: "STOP" } }] } }] }],
  });
  const beforeStop = sent.length;
  await request.post("/api/webhooks/whatsapp", { data: stop, headers: { "content-type": "application/json", "x-hub-signature-256": sign(stop) } });
  await expect.poll(() => sent.slice(beforeStop).some((s) => s.to === "2348032223333" && /Reply START/.test(s.text?.body ?? "")), { timeout: 10_000 }).toBe(true);
  await page.goto(personUrl);
  await expect(page.getByText(/Replied STOP on WhatsApp \(/)).toBeVisible();
  await expect(page.getByTestId("consent-warning")).toContainText("replied STOP");
  await expect(page.getByRole("button", { name: "Send automatically" })).toBeDisabled();
  const start = JSON.stringify({
    entry: [{ changes: [{ value: { metadata: { phone_number_id: PHONE_ID }, messages: [{ id: `wamid.start.${Date.now()}`, from: "2348032223333", type: "text", text: { body: "start" } }] } }] }],
  });
  await request.post("/api/webhooks/whatsapp", { data: start, headers: { "content-type": "application/json", "x-hub-signature-256": sign(start) } });
  await page.reload();
  await expect(page.getByTestId("consent-warning")).toHaveCount(0);
  await expect(page.getByText("WhatsApp opted in")).toBeVisible();

  // Webhook verification handshake.
  const hs = await request.get("/api/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=e2e-verify-token&hub.challenge=42");
  expect(await hs.text()).toBe("42");

  // Team alerts: a leader saves their own number and gets a test alert (outside the 24h window, so via the template).
  await page.goto("/w/grace-city/account#notifications");
  await page.getByLabel("Your WhatsApp number").fill("0803 555 9999");
  await page.getByRole("button", { name: "Save number" }).click();
  await expect(page.getByText("Saved. Alerts you switch on below will go to +2348035559999.")).toBeVisible();
  await expect(page.getByRole("switch", { name: "Follow-up assigned to me: WhatsApp" })).toBeVisible();
  await expect(page.getByRole("switch", { name: "Birthdays & anniversaries today: WhatsApp" })).toHaveCount(0);
  await page.getByRole("button", { name: "Send me a test" }).click();
  await expect(page.getByText("Test sent. Check WhatsApp on your phone.")).toBeVisible();
  expect(sent.at(-1)).toMatchObject({ to: "2348035559999", type: "template", template: { name: "church_message" } });
  expect(JSON.stringify(sent.at(-1))).toContain("Your WhatsApp notifications are working.");
});

test("broadcast without WhatsApp Business: a tap-through list that opens each person's message and ticks them off", async ({ page }) => {
  await signIn(page, "admin@hopechapel.demo");
  const slug = page.url().match(/\/w\/([^/?]+)/)![1]!;
  await page.goto(`/w/${slug}/messages/broadcasts/new`);
  await page.getByLabel("Broadcast name").fill("Sunday reminder");
  await page.getByLabel("Message").fill("Hi {{first_name}}, see you this Sunday at {{church_name}}!");
  await expect(page.getByTestId("recipient-count")).not.toHaveText("0");
  const total = Number(await page.getByTestId("recipient-count").textContent());
  await page.getByRole("button", { name: /Prepare list for/ }).click();
  await page.waitForURL(/\/messages\/broadcasts\/[0-9a-f-]{36}$/);
  await expect(page.getByText(`0 of ${total} sent`)).toBeVisible();
  const popup = page.waitForEvent("popup");
  await page.getByRole("button", { name: /^Open WhatsApp for \S+$/ }).click();
  const wa = await popup;
  expect(decodeURIComponent(wa.url().replace(/\+/g, " "))).toMatch(/see you this Sunday at Hope Chapel!/);
  await wa.close();
  await expect(page.getByText(`1 of ${total} sent`)).toBeVisible();
  await page.reload();
  await expect(page.getByText(`1 of ${total} sent`)).toBeVisible();
});
