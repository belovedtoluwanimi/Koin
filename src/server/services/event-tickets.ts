import "server-only";
import { randomBytes } from "node:crypto";
import { and, asc, eq, isNull, lt, sql } from "drizzle-orm";
import { z } from "zod";
import { formatMoney } from "@/lib/money";
import { systemCtx, type Ctx } from "@/server/authz/context";
import { runInTenant, type Tx } from "@/server/db";
import { eventRegistrations, events, organizations, people } from "@/server/db/schema";
import { appUrl, sendEmail } from "@/server/email";
import { NotFoundError, ValidationError } from "@/server/errors";
import { initializeTransaction, verifyTransaction, type PaystackTransaction } from "@/server/integrations/paystack";
import { audit } from "./audit";
import { CHECKOUT_HOLD_MINUTES, loadEvent, normalizeTicketCode, placesUsed, promoteWaitlist, setRegistrationStatus } from "./events";
import { loadConfig, planAllowsGiving } from "./online-giving";
import { displayName } from "./people";

/**
 * Tickets for events: the ticket page (with its QR code), paying for paid tickets through the church's
 * own Paystack, and checking people in at the door by scanning or typing their ticket code.
 *
 * Paying follows online giving: the payment is always checked with Paystack directly, and it's recorded
 * once, whichever of the return page and the webhook gets there first. A paid ticket is confirmed even if
 * its hold ran out meanwhile, because the person has paid; the team can refund and cancel if it's over.
 */

/** Paystack is connected and the plan includes online payments, so the church can sell tickets. */
export async function ticketsReady(tx: Tx, orgId: string) {
  return !!(await loadConfig(tx, orgId)) && (await planAllowsGiving(tx, orgId)).allowed;
}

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
        priceMinor: events.priceMinor,
        currency: events.currency,
        capacity: events.capacity,
        waitlist: events.waitlist,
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
  status: "registered" | "attended" | "cancelled" | "waitlisted" | "pending_payment" | "expired";
  firstName: string;
  guests: number;
  amountMinor: number | null;
  amountPaidMinor: number | null;
  currency: string;
  holdUntil: Date | null;
  waitlistPosition: number | null;
  canPay: boolean;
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
    const over = (event.endsAt ?? event.startsAt) < new Date();
    const expired = reg.status === "pending_payment" && (!reg.holdUntil || reg.holdUntil <= new Date());
    return {
      code,
      status: expired ? "expired" : reg.status,
      firstName: person.preferredName || person.firstName,
      guests: reg.guests,
      amountMinor: event.priceMinor ? event.priceMinor * (1 + reg.guests) : null,
      amountPaidMinor: reg.amountPaidMinor,
      currency: event.currency,
      holdUntil: reg.holdUntil,
      waitlistPosition,
      canPay: !over && !!event.priceMinor && (reg.status === "pending_payment") && !!person.email && (await ticketsReady(tx, orgId)),
      event: { id: event.id, title: event.title, startsAt: event.startsAt, endsAt: event.endsAt, location: event.location },
    };
  });
}

/**
 * Starts paying for a ticket and returns the Paystack page to send them to. A hold that ran out is
 * renewed if the places are still free; otherwise the event has filled up meanwhile.
 */
export async function startTicketPayment(org: { id: string; slug: string; name: string }, rawCode: string) {
  const code = normalizeTicketCode(rawCode);
  const reference = `kt_${randomBytes(12).toString("hex")}`;
  const { secretKey, email, amountMinor, currency, title, name } = await runInTenant(org.id, null, async (tx) => {
    const [found] = await tx
      .select({ id: eventRegistrations.id, eventId: eventRegistrations.eventId })
      .from(eventRegistrations)
      .where(and(eq(eventRegistrations.organizationId, org.id), eq(eventRegistrations.ticketCode, code)))
      .limit(1);
    if (!found) throw new NotFoundError("We couldn't find that ticket.");
    // Lock the event first (as registering does), so two people can't take the last place together.
    const e = await loadEvent(tx, org.id, found.eventId, true);
    const [t] = await ticketQuery(tx, org.id).where(eq(eventRegistrations.id, found.id));
    if (!t) throw new NotFoundError("We couldn't find that ticket.");
    const { reg, person } = t;
    if (!e.priceMinor) throw new ValidationError("This event is free, so there's nothing to pay.");
    if (reg.status !== "pending_payment") throw new ValidationError(reg.status === "waitlisted" ? "You're on the waiting list. We'll message you when a place opens up." : "There's nothing to pay for this ticket.");
    if ((e.endsAt ?? e.startsAt) < new Date()) throw new ValidationError("This event has already taken place.");
    if (!person.email) throw new ValidationError("This ticket has no email address for the receipt. Please contact the church.");
    const cfg = await loadConfig(tx, org.id);
    if (!cfg || !(await planAllowsGiving(tx, org.id)).allowed) throw new ValidationError("Paying online isn't available for this church just now. Please contact the church.");
    let holdUntil = reg.holdUntil;
    if (!holdUntil || holdUntil <= new Date()) {
      const used = await placesUsed(tx, e.id, reg.id);
      if (e.capacity !== null && e.capacity - used < 1 + reg.guests) throw new ValidationError("Sorry, the places held for you ran out and the event is now full.");
    }
    holdUntil = new Date(Math.max(holdUntil?.getTime() ?? 0, Date.now() + CHECKOUT_HOLD_MINUTES * 60_000));
    await tx.update(eventRegistrations).set({ paymentReference: reference, holdUntil }).where(eq(eventRegistrations.id, reg.id));
    return { secretKey: cfg.config.secretKey, email: person.email, amountMinor: e.priceMinor * (1 + reg.guests), currency: e.currency, title: e.title, name: displayName(person) };
  });
  const trx = await initializeTransaction(
    {
      email,
      amountMinor,
      currency,
      reference,
      callbackUrl: appUrl(`/c/${org.slug}/ticket/${code}`),
      metadata: {
        koin_ticket: true,
        custom_fields: [
          { display_name: "Event", variable_name: "event", value: title },
          { display_name: "Ticket", variable_name: "ticket", value: code },
          { display_name: "Name", variable_name: "name", value: name },
        ],
      },
    },
    secretKey,
  );
  return trx.authorization_url;
}

export type TicketPaymentOutcome = { status: "paid"; recordedNow: boolean } | { status: "pending" | "failed"; reason?: string } | { status: "unknown" };

/** Checks a ticket payment with Paystack and confirms the ticket. Safe to call any number of times. */
export async function completeTicket(orgId: string, reference: string): Promise<TicketPaymentOutcome> {
  if (!/^kt_[a-f0-9]{24}$/.test(reference)) return { status: "unknown" };
  const loaded = await runInTenant(orgId, null, async (tx) => {
    const [t] = await ticketQuery(tx, orgId).where(and(eq(eventRegistrations.organizationId, orgId), eq(eventRegistrations.paymentReference, reference)));
    return t ? { ...t, cfg: await loadConfig(tx, orgId) } : null;
  });
  if (!loaded) return { status: "unknown" };
  const { reg, event, person, cfg } = loaded;
  if (reg.paidAt) return { status: "paid", recordedNow: false };
  if (!cfg || !event.priceMinor) return { status: "pending", reason: "Online payments were turned off before this payment could be checked." };
  let trx: PaystackTransaction;
  try {
    trx = await verifyTransaction(reference, cfg.config.secretKey);
  } catch {
    return { status: "pending", reason: "We couldn't check with Paystack just now." };
  }
  if (trx.status !== "success") {
    if (["failed", "abandoned", "reversed"].includes(trx.status)) return { status: "failed", reason: trx.gateway_response || undefined };
    return { status: "pending" };
  }
  const expected = event.priceMinor * (1 + reg.guests);
  if (trx.amount !== expected || trx.currency !== event.currency) {
    console.error(`[koin:tickets] amount mismatch on ${reference}: expected ${expected} ${event.currency}, got ${trx.amount} ${trx.currency}`);
    return { status: "pending", reason: "The amount paid doesn't match this ticket. The church will look into it." };
  }
  const recorded = await runInTenant(orgId, null, async (tx) => {
    const [claimed] = await tx
      .update(eventRegistrations)
      .set({
        // Paid is paid: confirm it even if the hold ran out (or it was cancelled) meanwhile.
        status: reg.status === "attended" ? "attended" : "registered",
        holdUntil: null,
        paidAt: trx.paid_at ? new Date(trx.paid_at) : new Date(),
        amountPaidMinor: trx.amount,
      })
      .where(and(eq(eventRegistrations.id, reg.id), eq(eventRegistrations.paymentReference, reference), isNull(eventRegistrations.paidAt)))
      .returning({ id: eventRegistrations.id });
    if (!claimed) return false;
    await audit(tx, systemCtx(orgId), {
      action: "event.ticket_paid",
      summary: `${displayName(person)} paid for a ticket to ${event.title}`,
      resourceType: "event",
      resourceId: event.id,
      metadata: { amountMinor: trx.amount, currency: event.currency, reference, ticket: reg.ticketCode, guests: reg.guests },
    });
    const [org] = await tx.select({ name: organizations.name, slug: organizations.slug }).from(organizations).where(eq(organizations.id, orgId));
    return org!;
  });
  if (recorded && person.email) {
    await sendEmail({
      to: person.email,
      subject: `Your ticket for ${event.title}`,
      text: [
        `Dear ${person.preferredName || person.firstName},`,
        "",
        `Thank you. You've paid ${formatMoney(trx.amount, event.currency)} for ${1 + reg.guests === 1 ? "a place" : `${1 + reg.guests} places`} at ${event.title}.`,
        "",
        `Your ticket (show it at the door): ${appUrl(`/c/${recorded.slug}/ticket/${reg.ticketCode}`)}`,
        `Ticket code: ${reg.ticketCode}`,
        `Payment reference: ${reference}`,
        "",
        "Please keep this email as your receipt. Paystack will also send you its own payment receipt.",
        "",
        recorded.name,
      ].join("\n"),
    }).catch(() => undefined);
  }
  return { status: "paid", recordedNow: !!recorded };
}

/** When the return page loads, check the most recent payment for this ticket (if any). */
export async function checkTicketPayment(orgId: string, rawCode: string) {
  const code = normalizeTicketCode(rawCode);
  const [r] = await runInTenant(orgId, null, (tx) =>
    tx
      .select({ ref: eventRegistrations.paymentReference, paidAt: eventRegistrations.paidAt })
      .from(eventRegistrations)
      .where(and(eq(eventRegistrations.organizationId, orgId), eq(eventRegistrations.ticketCode, code)))
      .limit(1),
  );
  if (!r?.ref || r.paidAt) return null;
  return completeTicket(orgId, r.ref);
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
      return { ...base, ok: false, message: `${name} hasn't paid for this ticket yet.` };
  }
  await setRegistrationStatus(ctx, t.reg.id, "attended");
  return { ...base, ok: true, message: t.reg.guests ? `Welcome, ${name} (+${t.reg.guests} ${t.reg.guests === 1 ? "guest" : "guests"}).` : `Welcome, ${name}.` };
}

/* ─────────────────────────── Housekeeping ─────────────────────────── */

/**
 * Places held for people who didn't pay in time go back: the waiting list moves up for every upcoming
 * event that has someone waiting. Run by the periodic job.
 */
export async function releaseExpiredHolds(orgId: string) {
  return runInTenant(orgId, null, async (tx) => {
    const due = await tx
      .selectDistinct({ id: events.id })
      .from(events)
      .innerJoin(eventRegistrations, eq(eventRegistrations.eventId, events.id))
      .where(and(eq(events.organizationId, orgId), isNull(events.deletedAt), eq(events.waitlist, true), eq(eventRegistrations.status, "waitlisted"), sql`coalesce(${events.endsAt}, ${events.startsAt}) >= now()`))
      .orderBy(asc(events.id));
    let moved = 0;
    for (const e of due) moved += await promoteWaitlist(tx, orgId, e.id);
    return moved;
  });
}
