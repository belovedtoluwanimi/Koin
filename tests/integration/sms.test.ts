/** SMS through the church's own Termii account: connecting, consent, the plan, and falling back from WhatsApp. */
import { and, eq } from "drizzle-orm";
import { afterEach, describe, expect, it, vi } from "vitest";
import { runAsSystem, runInTenant } from "@/server/db";
import { PLANS } from "@/lib/plans";
import { integrations, messages, subscriptionPlans, subscriptions } from "@/server/db/schema";
import { encryptJson } from "@/server/encryption";
import { LimitError } from "@/server/errors";
import { smsPages } from "@/server/integrations/termii";
import { consentProblem } from "@/server/services/consent";
import { deliverMessage, sendMessage } from "@/server/services/messaging";
import { createPerson } from "@/server/services/people";
import * as sms from "@/server/services/sms";
import { makeChurch, type TestChurch } from "../support/factory";

type Call = { url: string; body: Record<string, unknown> | null };
const calls: Call[] = [];
/** Fakes Termii (and WhatsApp): each request takes the next response, or a success. */
function mockApis(responses: { ok: boolean; json: unknown }[] = []) {
  calls.length = 0;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: { body?: string }) => {
      calls.push({ url: String(url), body: init?.body ? JSON.parse(init.body) : null });
      const r =
        responses.shift() ??
        (String(url).includes("get-balance")
          ? { ok: true, json: { balance: 1520.5, currency: "NGN", user: "Grace" } }
          : String(url).includes("termii")
            ? { ok: true, json: { message_id: "tm-1", message: "Successfully Sent" } }
            : { ok: true, json: { messages: [{ id: "wamid.x" }] } });
      return { ok: r.ok, status: r.ok ? 200 : 400, json: async () => r.json } as Response;
    }),
  );
}
afterEach(() => vi.unstubAllGlobals());

async function church(name: string, plan = "growth") {
  const C = await makeChurch(name);
  await runInTenant(C.orgId, null, (tx) => tx.update(subscriptions).set({ planCode: plan }).where(eq(subscriptions.organizationId, C.orgId)));
  return C;
}
async function connect(C: TestChurch, fallback = true) {
  mockApis();
  await sms.connectSms(C.owner, { apiKey: "TL-test-key-123456", senderId: "GraceCity", route: "generic", fallback });
}
const termiiSends = () => calls.filter((c) => c.url.endsWith("/api/sms/send"));
const msgsFor = (C: TestChurch, personId: string) =>
  runInTenant(C.orgId, null, (tx) => tx.select().from(messages).where(and(eq(messages.organizationId, C.orgId), eq(messages.personId, personId))));

describe("SMS", () => {
  it("connects with a checked API key and shows the balance, never the key", async () => {
    const C = await church("SMS Connect");
    mockApis([{ ok: false, json: { message: "Invalid API key" } }]);
    await expect(sms.connectSms(C.owner, { apiKey: "TL-wrong-key-0000", senderId: "GraceCity" })).rejects.toThrow(/didn't accept the API key/);
    await expect(sms.connectSms(C.owner, { apiKey: "TL-test-key-123456", senderId: "Far too long name" })).rejects.toThrow(/3 to 11 characters/);
    await connect(C);
    const [row] = await runInTenant(C.orgId, null, (tx) => tx.select().from(integrations).where(and(eq(integrations.organizationId, C.orgId), eq(integrations.provider, "sms"))));
    expect(row!.displayInfo).toMatchObject({ provider: "Termii", senderId: "GraceCity", route: "generic", fallback: "on", balance: "NGN 1,520.5" });
    expect(JSON.stringify(row!.displayInfo)).not.toContain("TL-test");

    await sms.saveSmsSettings(C.owner, { senderId: "GCC", route: "dnd", fallback: false });
    expect(await runInTenant(C.orgId, null, (tx) => sms.smsFallbackOn(tx, C.orgId))).toBe(false);

    mockApis();
    expect(await sms.sendSmsTest(C.owner, "0803 111 2222")).toBe("+2348031112222");
    expect(termiiSends()[0]!.body).toMatchObject({ to: "2348031112222", from: "GCC", channel: "dnd", type: "plain" });
  });

  it("isn't available on plans without SMS", async () => {
    const C = await church("SMS Starter", "starter");
    mockApis();
    await expect(sms.connectSms(C.owner, { apiKey: "TL-test-key-123456", senderId: "GraceCity" })).rejects.toThrow(/Growth and above/);
  });

  it("sends only to people who agreed to SMS, and counts against the plan", async () => {
    const C = await church("SMS Send");
    await connect(C);
    const yes = await createPerson(C.owner, { firstName: "Yes", phone: "08030000001", smsOptIn: true });
    const no = await createPerson(C.owner, { firstName: "No", phone: "08030000002" });
    expect(consentProblem({ firstName: "No", whatsappOptIn: true, whatsappOptOutAt: null, emailOptOutAt: null, smsOptIn: false }, "sms")).toMatch(/hasn't agreed to receive SMS/);

    mockApis();
    const m = await sendMessage(C.owner, { personId: yes.id, channel: "sms", body: "Hello {{first_name}}" });
    expect(m.status).toBe("queued");
    await deliverMessage(C.orgId, m.id);
    expect(termiiSends()[0]!.body).toMatchObject({ to: "2348030000001", sms: "Hello Yes" });
    expect((await msgsFor(C, yes.id))[0]).toMatchObject({ status: "sent", providerMessageId: "tm-1" });

    const blocked = await sendMessage(C.owner, { personId: no.id, channel: "sms", body: "Hello" });
    expect(blocked).toMatchObject({ status: "not_sent" });
    expect(blocked.statusReason).toMatch(/hasn't agreed to receive SMS/);

    // A plan with room for one SMS a month: the one above used it.
    await runAsSystem(async (tx) => {
      await tx
        .insert(subscriptionPlans)
        .values({ code: "test_sms_one", name: "Test SMS One", description: "", currency: "NGN", priceMonthlyMinor: 0, priceYearlyMinor: 0, limits: { ...PLANS[2]!.limits, smsPerMonth: 1 } })
        .onConflictDoNothing();
      await tx.update(subscriptions).set({ planCode: "test_sms_one" }).where(eq(subscriptions.organizationId, C.orgId));
    });
    await expect(sendMessage(C.owner, { personId: yes.id, channel: "sms", body: "Again" })).rejects.toBeInstanceOf(LimitError);
    await expect(sendMessage(C.owner, { personId: yes.id, channel: "sms", body: "x".repeat(1000) })).rejects.toThrow(/too long for SMS/);
  });

  it("falls back to SMS when WhatsApp isn't allowed or fails, only for people who agreed to SMS", async () => {
    const C = await church("SMS Fallback");
    await connect(C);
    // No WhatsApp Business connected, and they haven't agreed to WhatsApp: SMS instead.
    const smsOnly = await createPerson(C.owner, { firstName: "Smsy", phone: "08030000003", smsOptIn: true });
    const m = await sendMessage(C.owner, { personId: smsOnly.id, channel: "whatsapp", body: "Welcome {{first_name}}" });
    expect(m).toMatchObject({ channel: "sms", status: "queued", body: "Welcome Smsy" });

    // Nobody agreed to anything: nothing goes.
    const neither = await createPerson(C.owner, { firstName: "Nope", phone: "08030000004" });
    expect(await sendMessage(C.owner, { personId: neither.id, channel: "whatsapp", body: "Hi" })).toMatchObject({ channel: "whatsapp", status: "not_sent" });
    // A long message isn't re-sent as several SMS pages.
    expect(await sendMessage(C.owner, { personId: smsOnly.id, channel: "whatsapp", body: "x".repeat(sms.SMS_FALLBACK_MAX_CHARS + 1) })).toMatchObject({ channel: "whatsapp", status: "not_sent" });

    // WhatsApp connected, they agreed to both, and WhatsApp fails: an SMS follows.
    await runInTenant(C.orgId, null, (tx) =>
      tx.insert(integrations).values({ organizationId: C.orgId, provider: "whatsapp", status: "connected", encryptedConfig: encryptJson({ accessToken: "x".repeat(30), phoneNumberId: "12345" }) }),
    );
    const both = await createPerson(C.owner, { firstName: "Both", phone: "08030000005", smsOptIn: true, whatsappOptIn: true });
    const w = await sendMessage(C.owner, { personId: both.id, channel: "whatsapp", body: "See you Sunday" });
    expect(w.channel).toBe("whatsapp");
    mockApis([{ ok: false, json: { error: { code: 131026, message: "Undeliverable" } } }]);
    await deliverMessage(C.orgId, w.id);
    const all = await msgsFor(C, both.id);
    expect(all.find((x) => x.channel === "whatsapp")).toMatchObject({ status: "failed" });
    expect(all.find((x) => x.channel === "sms")).toMatchObject({ status: "queued", body: "See you Sunday" });

    // Fallback switched off: no SMS.
    await sms.saveSmsSettings(C.owner, { senderId: "GraceCity", route: "generic", fallback: false });
    const off = await createPerson(C.owner, { firstName: "Off", phone: "08030000006", smsOptIn: true });
    expect(await sendMessage(C.owner, { personId: off.id, channel: "whatsapp", body: "Hi" })).toMatchObject({ channel: "whatsapp", status: "not_sent" });
  });

  it("counts SMS pages", () => {
    expect(smsPages("x".repeat(160))).toBe(1);
    expect(smsPages("x".repeat(161))).toBe(2);
    expect(smsPages("🙏".repeat(40))).toBe(2);
  });
});
