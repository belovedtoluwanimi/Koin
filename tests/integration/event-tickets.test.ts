/** Event tickets: waiting lists, paying for tickets through the church's own Paystack, and checking in by ticket code. */
import { createHmac } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { afterEach, describe, expect, it, vi } from "vitest";
import { systemCtx } from "@/server/authz/context";
import { runInTenant } from "@/server/db";
import { attendance, auditLogs, eventRegistrations, subscriptions } from "@/server/db/schema";
import * as tickets from "@/server/services/event-tickets";
import * as ev from "@/server/services/events";
import { connectGiving, handleGivingWebhook } from "@/server/services/online-giving";
import { createPerson } from "@/server/services/people";
import { makeChurch, type TestChurch } from "../support/factory";

const KEY = "sk_test_church0123456789abcdef";
const verified: Record<string, { status: string; amount?: number; currency?: string }> = {};
const initialized: Record<string, unknown>[] = [];

function mockPaystack() {
  initialized.length = 0;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: { body?: string }) => {
      const u = String(url);
      const body = init?.body ? JSON.parse(init.body) : null;
      const reply = (json: unknown) => ({ ok: true, status: 200, json: async () => json }) as Response;
      if (u.endsWith("/balance")) return reply({ status: true, data: [{ currency: "NGN", balance: 0 }] });
      if (u.endsWith("/transaction/initialize")) {
        initialized.push(body);
        return reply({ status: true, data: { authorization_url: `https://checkout.paystack.com/${body.reference}`, reference: body.reference } });
      }
      const ref = decodeURIComponent(u.split("/transaction/verify/")[1] ?? "");
      return reply({ status: true, data: { reference: ref, amount: 0, currency: "NGN", paid_at: new Date().toISOString(), ...(verified[ref] ?? { status: "ongoing" }) } });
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
const tomorrow = () => new Date(Date.now() + 86_400_000).toISOString().slice(0, 16);
const ready = (C: TestChurch) => (tx: Parameters<typeof tickets.ticketsReady>[0]) => tickets.ticketsReady(tx, C.orgId);
const register = (C: TestChurch, eventId: string, who: { firstName: string; email?: string; phone?: string }, guests = 0) =>
  runInTenant(C.orgId, null, (tx) => ev.registerPublic(systemCtx(C.orgId), eventId, { lastName: "", phone: "", email: "", ...who, guests, whatsappOptIn: false }, tx));
const regOf = (C: TestChurch, id: string) => runInTenant(C.orgId, null, async (tx) => (await tx.select().from(eventRegistrations).where(eq(eventRegistrations.id, id)))[0]!);

describe("event waiting lists", () => {
  it("puts people on the waiting list when full, and moves them up in order when places free", async () => {
    const C = await church("Waitlist");
    const id = await ev.saveEvent(C.owner, null, { title: "Couples' Dinner", startsAt: tomorrow(), capacity: "3", isPublic: true, registrationOpen: true, waitlist: true });

    const ada = await register(C, id, { firstName: "Ada", email: "ada@example.test" }, 1); // 2 places
    const ben = await register(C, id, { firstName: "Ben", email: "ben@example.test" }, 1); // doesn't fit (needs 2, 1 left)
    const cy = await register(C, id, { firstName: "Cy", email: "cy@example.test" }); // fits in the last place
    const dee = await register(C, id, { firstName: "Dee", email: "dee@example.test" });
    expect([ada.status, ben.status, cy.status, dee.status]).toEqual(["registered", "waitlisted", "registered", "waitlisted"]);
    expect(ada.ticketCode).toMatch(/^[A-HJ-NP-Z2-9]{8}$/);

    // Signing up again doesn't add them twice.
    expect(await register(C, id, { firstName: "Ben", email: "ben@example.test" }, 1)).toMatchObject({ already: true, status: "waitlisted" });
    expect(await tickets.publicTicket(C.orgId, dee.ticketCode)).toMatchObject({ status: "waitlisted", waitlistPosition: 2 });

    // Without a waiting list, a full event still says no.
    const closed = await ev.saveEvent(C.owner, null, { title: "Small Group", startsAt: tomorrow(), capacity: "1", isPublic: true, registrationOpen: true });
    await register(C, closed, { firstName: "Eve", email: "eve@example.test" });
    await expect(register(C, closed, { firstName: "Fay", email: "fay@example.test" })).rejects.toThrow(/full/i);

    // Ada cancels: her 2 places go to Ben (first in line, party of 2), not Dee.
    await ev.setRegistrationStatus(C.owner, ada.registrationId, "cancelled");
    expect((await regOf(C, ben.registrationId)).status).toBe("registered");
    expect((await regOf(C, dee.registrationId)).status).toBe("waitlisted");
    expect(await tickets.publicTicket(C.orgId, dee.ticketCode)).toMatchObject({ waitlistPosition: 1 });

    // More places: Dee moves up too.
    await ev.saveEvent(C.owner, id, { title: "Couples' Dinner", startsAt: tomorrow(), capacity: "4", isPublic: true, registrationOpen: true, waitlist: true });
    expect((await regOf(C, dee.registrationId)).status).toBe("registered");
    const { stats } = await ev.getEvent(C.owner, id);
    expect(stats).toMatchObject({ registered: 3, places: 4, waitlisted: 0, cancelled: 1 });
  });
});

describe("paid event tickets", () => {
  it("needs Paystack connected to set a price", async () => {
    const C = await church("Tickets Setup");
    await expect(ev.saveEvent(C.owner, null, { title: "Conference", startsAt: tomorrow(), price: "5,000", isPublic: true }, ready(C))).rejects.toThrow(/connect your church's Paystack/i);
    mockPaystack();
    await connectGiving(C.owner, { secretKey: KEY });
    await expect(ev.saveEvent(C.owner, null, { title: "Conference", startsAt: tomorrow(), price: "abc", isPublic: true }, ready(C))).rejects.toThrow();
    const id = await ev.saveEvent(C.owner, null, { title: "Conference", startsAt: tomorrow(), price: "5,000", isPublic: true }, ready(C));
    expect((await ev.getEvent(C.owner, id)).event.priceMinor).toBe(500_000);
  });

  it("holds places while someone pays, confirms the ticket once, and checks them in at the door", async () => {
    const C = await church("Tickets Pay");
    mockPaystack();
    await connectGiving(C.owner, { secretKey: KEY });
    const id = await ev.saveEvent(C.owner, null, { title: "Leaders' Retreat", startsAt: tomorrow(), capacity: "2", price: "5000", isPublic: true, registrationOpen: true, waitlist: true }, ready(C));

    // Email is needed for the ticket and receipt.
    await expect(register(C, id, { firstName: "Nomail", phone: "0803 111 2222" })).rejects.toThrow(/email/i);
    const ada = await register(C, id, { firstName: "Ada", email: "ada@example.test" }, 1);
    expect(ada.status).toBe("pending_payment");
    // Ada's held places count: the next person waits.
    const ben = await register(C, id, { firstName: "Ben", email: "ben@example.test" });
    expect(ben.status).toBe("waitlisted");

    const url = await tickets.startTicketPayment(orgOf(C), ada.ticketCode);
    const ref = url.split("/").at(-1)!;
    expect(ref).toMatch(/^kt_[a-f0-9]{24}$/);
    expect(initialized[0]).toMatchObject({ amount: 1_000_000, email: "ada@example.test", reference: ref, callback_url: expect.stringContaining(`/c/${C.slug}/ticket/${ada.ticketCode}`) });

    // Not paid yet; then underpaid: not confirmed.
    expect(await tickets.completeTicket(C.orgId, ref)).toMatchObject({ status: "pending" });
    verified[ref] = { status: "success", amount: 500_000, currency: "NGN" };
    expect(await tickets.completeTicket(C.orgId, ref)).toMatchObject({ status: "pending", reason: expect.stringMatching(/doesn't match/) });

    // Paid in full: the return page and the webhook arrive together; it's recorded once.
    verified[ref] = { status: "success", amount: 1_000_000, currency: "NGN" };
    const raw = JSON.stringify({ event: "charge.success", data: { reference: ref } });
    const sig = createHmac("sha512", KEY).update(raw).digest("hex");
    const [page, hook] = await Promise.all([tickets.checkTicketPayment(C.orgId, ada.ticketCode), handleGivingWebhook(C.orgId, raw, sig)]);
    expect([page?.status, hook?.status]).toEqual(["paid", "paid"]);
    const paidLogs = await runInTenant(C.orgId, null, (tx) => tx.select().from(auditLogs).where(and(eq(auditLogs.organizationId, C.orgId), eq(auditLogs.action, "event.ticket_paid"))));
    expect(paidLogs).toHaveLength(1);
    expect(await regOf(C, ada.registrationId)).toMatchObject({ status: "registered", amountPaidMinor: 1_000_000, holdUntil: null });
    expect(await tickets.publicTicket(C.orgId, ada.ticketCode)).toMatchObject({ status: "registered", amountPaidMinor: 1_000_000 });
    expect((await ev.getEvent(C.owner, id)).stats.paidMinor).toBe(1_000_000);
    // A paid event's price can't change any more.
    await expect(ev.saveEvent(C.owner, id, { title: "Leaders' Retreat", startsAt: tomorrow(), capacity: "2", price: "4000", isPublic: true }, ready(C))).rejects.toThrow(/already paid/);

    // At the door: the scanned link or typed code both work; wrong event, unpaid and repeat scans are clear.
    const other = await ev.saveEvent(C.owner, null, { title: "Other", startsAt: tomorrow(), isPublic: true });
    expect(await tickets.checkInTicket(C.owner, other, ada.ticketCode)).toMatchObject({ ok: false, message: expect.stringMatching(/for Leaders' Retreat/) });
    expect(await tickets.checkInTicket(C.owner, id, ben.ticketCode)).toMatchObject({ ok: false, message: expect.stringMatching(/waiting list/) });
    expect(await tickets.checkInTicket(C.owner, id, "nope1234")).toMatchObject({ ok: false });
    const scanned = await tickets.checkInTicket(C.owner, id, `https://koin.example/c/${C.slug}/ticket/${ada.ticketCode}`);
    expect(scanned).toMatchObject({ ok: true, guests: 1, message: expect.stringMatching(/Welcome, Ada/) });
    expect(await tickets.checkInTicket(C.owner, id, ada.ticketCode.toLowerCase())).toMatchObject({ ok: true, message: expect.stringMatching(/already checked in/) });
    const seen = await runInTenant(C.orgId, null, (tx) => tx.select().from(attendance).where(and(eq(attendance.eventId, id), eq(attendance.kind, "event"))));
    expect(seen).toHaveLength(1);

    // Another church can't see or complete this church's tickets.
    const stranger = await church("Tickets Other");
    expect(await tickets.publicTicket(stranger.orgId, ada.ticketCode)).toBeNull();
    expect(await tickets.completeTicket(stranger.orgId, ref)).toEqual({ status: "unknown" });
    await expect(tickets.checkInTicket(stranger.owner, id, ada.ticketCode)).resolves.toMatchObject({ ok: false });
  });

  it("lets unpaid holds lapse so the waiting list moves up with a day to pay", async () => {
    const C = await church("Tickets Lapse");
    mockPaystack();
    await connectGiving(C.owner, { secretKey: KEY });
    const id = await ev.saveEvent(C.owner, null, { title: "Concert", startsAt: tomorrow(), capacity: "1", price: "2000", isPublic: true, registrationOpen: true, waitlist: true }, ready(C));
    const ada = await register(C, id, { firstName: "Ada", email: "ada@example.test" });
    const ben = await register(C, id, { firstName: "Ben", email: "ben@example.test" });
    expect(ben.status).toBe("waitlisted");

    // Ada's 30 minutes run out without paying.
    await runInTenant(C.orgId, null, (tx) => tx.update(eventRegistrations).set({ holdUntil: new Date(Date.now() - 60_000) }).where(eq(eventRegistrations.id, ada.registrationId)));
    expect(await tickets.publicTicket(C.orgId, ada.ticketCode)).toMatchObject({ status: "expired" });
    expect(await tickets.releaseExpiredHolds(C.orgId)).toBe(1);
    const b = await regOf(C, ben.registrationId);
    expect(b.status).toBe("pending_payment");
    expect(b.holdUntil!.getTime() - Date.now()).toBeGreaterThan(23 * 3_600_000);
    // Ada is too late now: Ben holds the only place.
    await expect(tickets.startTicketPayment(orgOf(C), ada.ticketCode)).rejects.toThrow(/full/);

    // Staff can still confirm someone who paid in cash.
    await ev.setRegistrationStatus(C.owner, ben.registrationId, "registered");
    expect((await regOf(C, ben.registrationId)).status).toBe("registered");
  });

  it("is only for plans with online payments, and member-app registration points paid events to the ticket page", async () => {
    const C = await church("Tickets Starter", "starter");
    mockPaystack();
    await expect(ev.saveEvent(C.owner, null, { title: "Paid", startsAt: tomorrow(), price: "1000", isPublic: true }, ready(C))).rejects.toThrow(/Paystack/);

    const G = await church("Tickets Member");
    await connectGiving(G.owner, { secretKey: KEY });
    const id = await ev.saveEvent(G.owner, null, { title: "Paid", startsAt: tomorrow(), price: "1000", isPublic: true, registrationOpen: true }, ready(G));
    const p = await createPerson(G.owner, { firstName: "Mem", lastName: "Ber", email: "mem@example.test" });
    await expect(ev.registerMember(G.orgId, id, p.id, 0)).rejects.toThrow(/paid tickets/);
  });
});
