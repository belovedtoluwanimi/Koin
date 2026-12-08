import "server-only";
import { and, eq, isNull, lt, sql } from "drizzle-orm";
import { z } from "zod";
import type { Ctx } from "@/server/authz/context";
import { runInTenant, type Tx } from "@/server/db";
import { eventRegistrations, events, people } from "@/server/db/schema";
import { NotFoundError } from "@/server/errors";
import { normalizeTicketCode, setRegistrationStatus } from "./events";
import { displayName } from "./people";

/**
 * Tickets for events: the ticket page (with its QR code), and checking people in at the door by
 * scanning or typing their ticket code.
 */

const ticketQuery = (tx: Tx, orgId: string) =>
  tx
    .select({
      reg: eventRegistrations,
      event: {
        id: events.id,
        title: events.title,
        startsAt: events.startsAt,
        endsAt: events.endsAt,
        location: events.location,
      },
      person: { id: people.id, firstName: people.firstName, lastName: people.lastName, preferredName: people.preferredName, email: people.email, phone: people.phone },
    })
    .from(eventRegistrations)
    .innerJoin(events, eq(events.id, eventRegistrations.eventId))
    .innerJoin(people, eq(people.id, eventRegistrations.personId))
    .where(and(eq(eventRegistrations.organizationId, orgId), isNull(events.deletedAt), isNull(people.deletedAt)))
    .$dynamic();

export type PublicTicket = {
  code: string;
  status: "registered" | "attended" | "cancelled" | "waitlisted" | "expired";
  firstName: string;
  guests: number;
  waitlistPosition: number | null;
  event: { id: string; title: string; startsAt: Date; endsAt: Date | null; location: string | null };
};

/** A ticket by its code, for the public ticket page. Holds only the ticket holder's first name. */
export async function publicTicket(orgId: string, rawCode: string): Promise<PublicTicket | null> {
  const code = normalizeTicketCode(rawCode);
  if (code.length < 6) return null;
  return runInTenant(orgId, null, async (tx) => {
    const [t] = await ticketQuery(tx, orgId).where(and(eq(eventRegistrations.organizationId, orgId), eq(eventRegistrations.ticketCode, code), isNull(events.deletedAt), isNull(people.deletedAt)));
    if (!t) return null;
    const { reg, event, person } = t;
    let waitlistPosition: number | null = null;
    if (reg.status === "waitlisted") {
      const [p] = await tx
        .select({ n: sql<number>`count(*)::int` })
        .from(eventRegistrations)
        .where(and(eq(eventRegistrations.eventId, event.id), eq(eventRegistrations.status, "waitlisted"), lt(eventRegistrations.createdAt, reg.createdAt)));
      waitlistPosition = (p?.n ?? 0) + 1;
    }
    return {
      code,
      // Old tickets that were never paid for (from when tickets could be sold) have lapsed.
      status: reg.status === "pending_payment" ? "expired" : reg.status,
      firstName: person.preferredName || person.firstName,
      guests: reg.guests,
      waitlistPosition,
      event: { id: event.id, title: event.title, startsAt: event.startsAt, endsAt: event.endsAt, location: event.location },
    };
  });
}

/* ─────────────────────────── Checking in at the door ─────────────────────────── */

export type CheckInResult = {
  ok: boolean;
  message: string;
  name?: string;
  guests?: number;
  registrationId?: string;
};

/** Checks someone in by their ticket code (scanned or typed). Only confirmed tickets for this event. */
export async function checkInTicket(ctx: Ctx, eventId: string, rawCode: string): Promise<CheckInResult> {
  ctx.require("events.manage");
  const code = normalizeTicketCode(rawCode);
  if (!z.uuid().safeParse(eventId).success) throw new NotFoundError("We couldn't find that event.");
  if (code.length < 6) return { ok: false, message: "That isn't a ticket code." };
  const t = await ctx.run(async (tx) => {
    const [row] = await ticketQuery(tx, ctx.orgId).where(and(eq(eventRegistrations.organizationId, ctx.orgId), eq(eventRegistrations.ticketCode, code)));
    return row ?? null;
  });
  if (!t) return { ok: false, message: `No ticket with the code ${code}.` };
  const name = displayName(t.person);
  const base = { name, guests: t.reg.guests, registrationId: t.reg.id };
  if (t.event.id !== eventId) return { ...base, ok: false, message: `${name}'s ticket is for ${t.event.title}, not this event.` };
  switch (t.reg.status) {
    case "attended":
      return { ...base, ok: true, message: `${name} is already checked in.` };
    case "cancelled":
      return { ...base, ok: false, message: `${name}'s registration was cancelled.` };
    case "waitlisted":
      return { ...base, ok: false, message: `${name} is on the waiting list and doesn't have a place yet.` };
    case "pending_payment":
      return { ...base, ok: false, message: `${name}'s ticket was never confirmed.` };
  }
  await setRegistrationStatus(ctx, t.reg.id, "attended");
  return { ...base, ok: true, message: t.reg.guests ? `Welcome, ${name} (+${t.reg.guests} ${t.reg.guests === 1 ? "guest" : "guests"}).` : `Welcome, ${name}.` };
}

