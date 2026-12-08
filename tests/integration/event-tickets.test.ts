/** Event tickets: waiting lists, free tickets and checking in by ticket code. */
import { and, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { systemCtx } from "@/server/authz/context";
import { runInTenant } from "@/server/db";
import { attendance, eventRegistrations, subscriptions } from "@/server/db/schema";
import * as tickets from "@/server/services/event-tickets";
import * as ev from "@/server/services/events";
import { createPerson } from "@/server/services/people";
import { makeChurch, type TestChurch } from "../support/factory";

async function church(name: string, plan = "growth") {
  const C = await makeChurch(name);
  await runInTenant(C.orgId, null, (tx) => tx.update(subscriptions).set({ planCode: plan }).where(eq(subscriptions.organizationId, C.orgId)));
  return C;
}
const tomorrow = () => new Date(Date.now() + 86_400_000).toISOString().slice(0, 16);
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

describe("tickets and check-in", () => {
  it("gives every registration a ticket, and checks people in at the door by code", async () => {
    const C = await church("Tickets Door");
    const id = await ev.saveEvent(C.owner, null, { title: "Leaders' Retreat", startsAt: tomorrow(), capacity: "2", isPublic: true, registrationOpen: true, waitlist: true });

    // No email needed: tickets are free.
    const ada = await register(C, id, { firstName: "Ada", phone: "0803 111 2222" }, 1);
    expect(ada.status).toBe("registered");
    const ben = await register(C, id, { firstName: "Ben", email: "ben@example.test" });
    expect(ben.status).toBe("waitlisted");
    expect(await tickets.publicTicket(C.orgId, ada.ticketCode)).toMatchObject({ status: "registered", firstName: "Ada", guests: 1 });

    // At the door: the scanned link or typed code both work; wrong event, waiting list and repeat scans are clear.
    const other = await ev.saveEvent(C.owner, null, { title: "Other", startsAt: tomorrow(), isPublic: true });
    expect(await tickets.checkInTicket(C.owner, other, ada.ticketCode)).toMatchObject({ ok: false, message: expect.stringMatching(/for Leaders' Retreat/) });
    expect(await tickets.checkInTicket(C.owner, id, ben.ticketCode)).toMatchObject({ ok: false, message: expect.stringMatching(/waiting list/) });
    expect(await tickets.checkInTicket(C.owner, id, "nope1234")).toMatchObject({ ok: false });
    const scanned = await tickets.checkInTicket(C.owner, id, `https://koin.example/c/${C.slug}/ticket/${ada.ticketCode}`);
    expect(scanned).toMatchObject({ ok: true, guests: 1, message: expect.stringMatching(/Welcome, Ada/) });
    expect(await tickets.checkInTicket(C.owner, id, ada.ticketCode.toLowerCase())).toMatchObject({ ok: true, message: expect.stringMatching(/already checked in/) });
    const seen = await runInTenant(C.orgId, null, (tx) => tx.select().from(attendance).where(and(eq(attendance.eventId, id), eq(attendance.kind, "event"))));
    expect(seen).toHaveLength(1);

    // Another church can't see or use this church's tickets.
    const stranger = await church("Tickets Other");
    expect(await tickets.publicTicket(stranger.orgId, ada.ticketCode)).toBeNull();
    await expect(tickets.checkInTicket(stranger.owner, id, ada.ticketCode)).resolves.toMatchObject({ ok: false });
  });

  it("treats old unpaid tickets as lapsed: they hold no place and can't be checked in", async () => {
    const C = await church("Tickets Legacy");
    const id = await ev.saveEvent(C.owner, null, { title: "Concert", startsAt: tomorrow(), capacity: "1", isPublic: true, registrationOpen: true, waitlist: true });
    const ada = await register(C, id, { firstName: "Ada", email: "ada@example.test" });
    // A ticket left waiting for payment from when tickets could be sold.
    await runInTenant(C.orgId, null, (tx) => tx.update(eventRegistrations).set({ status: "pending_payment", holdUntil: new Date(Date.now() + 3_600_000) }).where(eq(eventRegistrations.id, ada.registrationId)));
    expect(await tickets.publicTicket(C.orgId, ada.ticketCode)).toMatchObject({ status: "expired" });
    expect(await tickets.checkInTicket(C.owner, id, ada.ticketCode)).toMatchObject({ ok: false });
    // Its place is free again, and registering again confirms it.
    expect((await register(C, id, { firstName: "Ben", email: "ben@example.test" })).status).toBe("registered");
    expect((await ev.getEvent(C.owner, id)).stats).toMatchObject({ registered: 1, places: 1 });

    // Staff can still give the place back by hand.
    await ev.setRegistrationStatus(C.owner, ada.registrationId, "cancelled");
    expect((await regOf(C, ada.registrationId)).status).toBe("cancelled");
  });

  it("lets members register for any open event from the member app", async () => {
    const C = await church("Tickets Member");
    const id = await ev.saveEvent(C.owner, null, { title: "Picnic", startsAt: tomorrow(), isPublic: true, registrationOpen: true });
    const p = await createPerson(C.owner, { firstName: "Mem", lastName: "Ber", email: "mem@example.test" });
    expect(await ev.registerMember(C.orgId, id, p.id, 0)).toMatchObject({ status: "registered", already: false });
  });
});
