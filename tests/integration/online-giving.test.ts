/** Online giving through the church's own Paystack: connecting, starting a gift, recording it once, and statements. */
import { createHmac } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { afterEach, describe, expect, it, vi } from "vitest";
import { runInTenant } from "@/server/db";
import { donations, integrations, onlineGifts, subscriptions } from "@/server/db/schema";
import { listFunds } from "@/server/services/giving";
import * as giving from "@/server/services/online-giving";
import { createPerson } from "@/server/services/people";
import { makeChurch, type TestChurch } from "../support/factory";

const KEY = "sk_test_church0123456789abcdef";
type Call = { url: string; auth: string; body: Record<string, unknown> | null };
const calls: Call[] = [];
/** What Paystack's verify call says about each reference. */
const verified: Record<string, { status: string; amount?: number; currency?: string; gateway_response?: string }> = {};

function mockPaystack(opts: { badKey?: boolean } = {}) {
  calls.length = 0;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: { body?: string; headers?: Record<string, string> }) => {
      const u = String(url);
      const body = init?.body ? JSON.parse(init.body) : null;
      calls.push({ url: u, auth: init?.headers?.Authorization ?? "", body });
      const reply = (ok: boolean, json: unknown) => ({ ok, status: ok ? 200 : 401, json: async () => json }) as Response;
      if (opts.badKey) return reply(false, { status: false, message: "Invalid key" });
      if (u.endsWith("/balance")) return reply(true, { status: true, data: [{ currency: "NGN", balance: 1_234_500 }] });
      if (u.endsWith("/transaction/initialize")) return reply(true, { status: true, data: { authorization_url: `https://checkout.paystack.com/${body.reference}`, reference: body.reference } });
      const ref = decodeURIComponent(u.split("/transaction/verify/")[1] ?? "");
      const v = verified[ref] ?? { status: "ongoing" };
      return reply(true, { status: true, data: { reference: ref, amount: 0, currency: "NGN", paid_at: new Date().toISOString(), ...v } });
    }),
  );
}
afterEach(() => vi.unstubAllGlobals());

async function church(name: string, plan = "growth") {
  const C = await makeChurch(name);
  await runInTenant(C.orgId, null, (tx) => tx.update(subscriptions).set({ planCode: plan }).where(eq(subscriptions.organizationId, C.orgId)));
  return C;
}
const orgOf = (C: TestChurch) => ({ id: C.orgId, slug: C.slug, name: C.owner.org.name });
const refOf = (url: string) => url.split("/").at(-1)!;
const giftsOf = (C: TestChurch) => runInTenant(C.orgId, null, (tx) => tx.select().from(onlineGifts).where(eq(onlineGifts.organizationId, C.orgId)));
const donationsOf = (C: TestChurch) =>
  runInTenant(C.orgId, null, (tx) => tx.select().from(donations).where(and(eq(donations.organizationId, C.orgId), eq(donations.method, "online"))));

describe("online giving", () => {
  it("connects with a checked secret key on Growth and above, never storing the key in view", async () => {
    const starter = await church("Give Starter", "starter");
    mockPaystack();
    await expect(giving.connectGiving(starter.owner, { secretKey: KEY })).rejects.toThrow(/Growth and above/);

    const C = await church("Give Connect");
    await expect(giving.connectGiving(C.owner, { secretKey: "pk_test_publickey" })).rejects.toThrow(/sk_live_ or sk_test_/);
    mockPaystack({ badKey: true });
    await expect(giving.connectGiving(C.owner, { secretKey: KEY })).rejects.toThrow(/didn't accept/);
    mockPaystack();
    expect(await giving.connectGiving(C.owner, { secretKey: KEY })).toBe("test");
    expect(calls[0]!.auth).toBe(`Bearer ${KEY}`);
    const [row] = await runInTenant(C.orgId, null, (tx) => tx.select().from(integrations).where(and(eq(integrations.organizationId, C.orgId), eq(integrations.provider, "paystack"))));
    expect(row!.displayInfo).toMatchObject({ provider: "Paystack", mode: "test", balance: "NGN 12,345" });
    expect(JSON.stringify(row!.displayInfo)).not.toContain(KEY);
    expect((await giving.givingIntegrationStatus(C.owner)).webhookUrl).toContain(`/api/webhooks/giving/${C.orgId}`);

    // Only active funds are offered; nothing at all before connecting.
    expect(await giving.publicGiving(starter.orgId)).toBeNull();
    const pub = await giving.publicGiving(C.orgId);
    expect(pub).toMatchObject({ testMode: true });
    expect(pub!.funds.map((f) => f.name)).toContain("Tithe");
  });

  it("records a paid gift once, from the return page or the webhook, matched to the person by email", async () => {
    const C = await church("Give Record");
    mockPaystack();
    await giving.connectGiving(C.owner, { secretKey: KEY });
    const [tithe] = await listFunds(C.owner, true);
    const ada = await createPerson(C.owner, { firstName: "Ada", lastName: "Obi", email: "ada@example.test" });

    await expect(giving.startGift(orgOf(C), { fundId: tithe!.id, amount: "50", name: "Ada Obi", email: "ada@example.test", phone: "" })).rejects.toThrow(/smallest online gift/);
    const url = await giving.startGift(orgOf(C), { fundId: tithe!.id, amount: "25,000", name: "Ada Obi", email: "ADA@example.test", phone: "" });
    const ref = refOf(url);
    expect(ref).toMatch(/^kg_[a-f0-9]{24}$/);
    const init = calls.find((c) => c.url.endsWith("/transaction/initialize"))!;
    expect(init.auth).toBe(`Bearer ${KEY}`);
    expect(init.body).toMatchObject({ amount: 2_500_000, currency: "NGN", email: "ada@example.test", reference: ref, callback_url: expect.stringContaining(`/c/${C.slug}/give/thanks`) });

    // Not paid yet: nothing recorded.
    expect(await giving.completeGift(C.orgId, ref)).toMatchObject({ status: "pending" });
    expect(await donationsOf(C)).toHaveLength(0);

    // Paid: the return page and the webhook arrive together; it's recorded once.
    verified[ref] = { status: "success", amount: 2_500_000, currency: "NGN" };
    const raw = JSON.stringify({ event: "charge.success", data: { reference: ref, status: "success", amount: 2_500_000, currency: "NGN" } });
    const sig = createHmac("sha512", KEY).update(raw).digest("hex");
    const [page, hook] = await Promise.all([giving.completeGift(C.orgId, ref), giving.handleGivingWebhook(C.orgId, raw, sig)]);
    expect(page).toMatchObject({ status: "paid", amountMinor: 2_500_000, fundName: tithe!.name });
    expect(hook).toMatchObject({ status: "paid" });
    const recorded = await donationsOf(C);
    expect(recorded).toHaveLength(1);
    expect(recorded[0]).toMatchObject({ personId: ada.id, amountMinor: 2_500_000, reference: ref, fundId: tithe!.id, note: null });
    expect((await giftsOf(C))[0]).toMatchObject({ status: "paid", personId: ada.id, donationId: recorded[0]!.id });

    // Again later: still one.
    expect(await giving.completeGift(C.orgId, ref)).toMatchObject({ status: "paid", recordedNow: false });
    expect(await donationsOf(C)).toHaveLength(1);
  });

  it("refuses forged webhooks, wrong amounts and other churches' references", async () => {
    const C = await church("Give Safety");
    const other = await church("Give Other");
    mockPaystack();
    await giving.connectGiving(C.owner, { secretKey: KEY });
    const [fund] = await listFunds(C.owner, true);
    const ref = refOf(await giving.startGift(orgOf(C), { fundId: fund!.id, amount: "10000", name: "Stranger Danger", email: "new@example.test", phone: "0803 555 0000" }));

    const raw = JSON.stringify({ event: "charge.success", data: { reference: ref } });
    expect(await giving.handleGivingWebhook(C.orgId, raw, createHmac("sha512", "sk_test_wrongkey").update(raw).digest("hex"))).toBeNull();
    expect(await giving.handleGivingWebhook(C.orgId, raw, null)).toBeNull();

    // Paystack says less was paid than the gift: not recorded.
    verified[ref] = { status: "success", amount: 100, currency: "NGN" };
    expect(await giving.completeGift(C.orgId, ref)).toMatchObject({ status: "pending", reason: expect.stringMatching(/doesn't match/) });
    // Another church can't complete this church's gift.
    expect(await giving.completeGift(other.orgId, ref)).toEqual({ status: "unknown" });
    expect(await donationsOf(C)).toHaveLength(0);

    // Paid in full by someone not in People: recorded with their details in the note.
    verified[ref] = { status: "success", amount: 1_000_000, currency: "NGN" };
    await giving.completeGift(C.orgId, ref);
    expect((await donationsOf(C))[0]).toMatchObject({ personId: null, note: expect.stringContaining("Stranger Danger (new@example.test, 08035550000)") });

    // A failed payment is marked failed.
    const ref2 = refOf(await giving.startGift(orgOf(C), { fundId: fund!.id, amount: "500", name: "Card Declined", email: "d@example.test", phone: "" }));
    verified[ref2] = { status: "failed", gateway_response: "Declined" };
    expect(await giving.completeGift(C.orgId, ref2)).toEqual({ status: "failed", reason: "Declined" });
    expect((await giftsOf(C)).find((g) => g.reference === ref2)).toMatchObject({ status: "failed" });
  });

  it("builds a yearly statement for one person", async () => {
    const C = await church("Give Statement");
    const [tithe, offering] = await listFunds(C.owner, true);
    const p = await createPerson(C.owner, { firstName: "Bola", lastName: "Ade" });
    const { recordDonation } = await import("@/server/services/giving");
    await recordDonation(C.owner, { personId: p.id, fundId: tithe!.id, amount: "10000", receivedAt: "2025-03-02" });
    await recordDonation(C.owner, { personId: p.id, fundId: offering!.id, amount: "2500", receivedAt: "2025-11-30" });
    await recordDonation(C.owner, { personId: p.id, fundId: tithe!.id, amount: "9999", receivedAt: "2024-12-31" });
    const s = await giving.givingStatement(C.owner, p.id, 2025);
    expect(s.rows).toHaveLength(2);
    expect(s.totals).toEqual([{ currency: "NGN", total: 1_250_000 }]);
    expect(s.byFund).toHaveLength(2);
    const viewer = await C.member("followup_leader");
    await expect(giving.givingStatement(viewer, p.id, 2025)).rejects.toThrow(/permission/);
  });
});
