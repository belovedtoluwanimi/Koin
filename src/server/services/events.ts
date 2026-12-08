import "server-only";
import { randomInt } from "node:crypto";
import { and, asc, desc, eq, inArray, isNull, ne, or, sql } from "drizzle-orm";
import { z } from "zod";
import { todayIn, zonedToUtc } from "@/lib/dates";
import { systemCtx, type Ctx } from "@/server/authz/context";
import { runInTenant, type Tx } from "@/server/db";
import { q } from "@/server/db/sql";
import { activities, attendance, eventRegistrations, events, organizations, people } from "@/server/db/schema";
import { appUrl } from "@/server/email";
import { ForbiddenError, NotFoundError, ValidationError } from "@/server/errors";
import { recordActivity } from "./activity";
import { audit } from "./audit";
import { churchCalendar } from "./calendar";
import { createVisitor } from "./followup";
import { sendMessage } from "./messaging";
import { personInput, phoneSchema } from "./people";

/**
 * Events with registration. Staff manage events in the workspace; public
 * events can be registered for at /c/[slug]/events. Capacity counts each
 * registrant plus their guests, and is enforced under a row lock.
 *
 * Paid events (a ticket price) take payment through the church's own Paystack (event-tickets.ts):
 * a registration waits as "pending_payment", holding its places until hold_until. When an event is
 * full and has a waiting list, people join it ("waitlisted") and are moved up, in order, as places
 * free. Every registration has a ticket code, shown as a QR code, for checking in at the door.
 */

/** How long a place is held while someone pays, and for someone offered a place from the waiting list. */
export const CHECKOUT_HOLD_MINUTES = 30;
export const OFFER_HOLD_HOURS = 24;

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const newTicketCode = () => Array.from({ length: 8 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join("");
/** The code from a scanned QR (a ticket link) or typed by hand. */
export const normalizeTicketCode = (raw: string) => (raw.trim().split(/[/?#]/).filter(Boolean).at(-1) ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 12);

const uuid = z.uuid();
const ensureId = (id: string) => {
  if (!uuid.safeParse(id).success) throw new NotFoundError("We couldn't find that event.");
};

function requireView(ctx: Ctx) {
  if (!ctx.can("events.view") && !ctx.can("events.manage")) throw new ForbiddenError();
}

const optional = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => v || null)
    .nullish();

/** Form input. Date-times are wall-clock "YYYY-MM-DDTHH:MM" in the church's time zone. */
export const eventInput = z.object({
  title: z.string().trim().min(3, "Give the event a title").max(120),
  description: optional(4000),
  startsAt: z.string().trim().min(1, "When does it start?"),
  endsAt: z.string().trim().nullish(),
  location: optional(200),
  capacity: z
    .union([z.number(), z.string().trim()])
    .transform((v) => (v === "" ? null : Number(v)))
    .refine((v) => v === null || (Number.isInteger(v) && v >= 1 && v <= 100000), "Capacity must be a whole number from 1")
    .nullish(),
  isPublic: z.boolean().default(false),
  registrationOpen: z.boolean().default(true),
  /** Ticket price per place, as typed ("2,500"); empty = free. */
  price: z
    .string()
    .trim()
    .nullish()
    .transform((v, c) => {
      if (!v) return null;
      const n = Number(v.replace(/[,\s₦]/g, ""));
      if (!Number.isFinite(n) || n < 0 || n > 10_000_000) {
        c.addIssue({ code: "custom", message: "Enter a ticket price in naira, or leave it empty for a free event" });
        return z.NEVER;
      }
      return n === 0 ? null : Math.round(n * 100);
    }),
  waitlist: z.boolean().default(false),
});

/** A registration that holds places: registered, attended, or waiting for payment within its hold. */
const holdsPlace = sql`(${q(eventRegistrations.status)} in ('registered', 'attended') or (${q(eventRegistrations.status)} = 'pending_payment' and ${q(eventRegistrations.holdUntil)} > now()))`;
/** Places taken: registrants plus guests who hold a place. */
const placesTaken = sql<number>`(select coalesce(sum(1 + ${q(eventRegistrations.guests)}), 0)::int from ${eventRegistrations} where ${q(eventRegistrations.eventId)} = ${q(events.id)} and ${holdsPlace})`;
const registeredCount = sql<number>`(select count(*)::int from ${eventRegistrations} where ${q(eventRegistrations.eventId)} = ${q(events.id)} and ${q(eventRegistrations.status)} in ('registered', 'attended'))`;
const waitlistCount = sql<number>`(select count(*)::int from ${eventRegistrations} where ${q(eventRegistrations.eventId)} = ${q(events.id)} and ${q(eventRegistrations.status)} = 'waitlisted')`;
const attendedCount = sql<number>`(select count(*)::int from ${eventRegistrations} where ${q(eventRegistrations.eventId)} = ${q(events.id)} and ${q(eventRegistrations.status)} = 'attended')`;

const endOf = sql`coalesce(${events.endsAt}, ${events.startsAt} + interval '3 hours')`;

export async function listEvents(ctx: Ctx, scope: "upcoming" | "past" = "upcoming") {
  requireView(ctx);
  return ctx.run((tx) =>
    tx
      .select({
        id: events.id,
        title: events.title,
        startsAt: events.startsAt,
        endsAt: events.endsAt,
        location: events.location,
        capacity: events.capacity,
        isPublic: events.isPublic,
        registrationOpen: events.registrationOpen,
        places: placesTaken,
        registered: registeredCount,
        attended: attendedCount,
        waitlisted: waitlistCount,
        priceMinor: events.priceMinor,
      })
      .from(events)
      .where(and(eq(events.organizationId, ctx.orgId), isNull(events.deletedAt), scope === "upcoming" ? sql`${endOf} >= now()` : sql`${endOf} < now()`))
      .orderBy(scope === "upcoming" ? asc(events.startsAt) : desc(events.startsAt))
      .limit(100),
  );
}

export async function loadEvent(tx: Tx, orgId: string, id: string, lock = false) {
  ensureId(id);
  const query = tx
    .select()
    .from(events)
    .where(and(eq(events.id, id), eq(events.organizationId, orgId), isNull(events.deletedAt)))
    .limit(1);
  const [e] = lock ? await query.for("update") : await query;
  if (!e) throw new NotFoundError("We couldn't find that event.");
  return e;
}

export async function placesUsed(tx: Tx, eventId: string, exceptRegistration?: string) {
  const [r] = await tx
    .select({ n: sql<number>`coalesce(sum(1 + ${eventRegistrations.guests}), 0)::int` })
    .from(eventRegistrations)
    .where(and(eq(eventRegistrations.eventId, eventId), holdsPlace, exceptRegistration ? ne(eventRegistrations.id, exceptRegistration) : undefined));
  return r?.n ?? 0;
}

const fits = (e: { capacity: number | null }, used: number, wanted: number) => e.capacity === null || e.capacity - used >= wanted;

export function assertCapacity(e: { capacity: number | null }, used: number, wanted: number) {
  if (e.capacity === null) return;
  const left = Math.max(e.capacity - used, 0);
  if (wanted > left) {
    throw new ValidationError(
      left === 0 ? "Sorry, this event is full." : `Sorry, there ${left === 1 ? "is only 1 place" : `are only ${left} places`} left.`,
      { guests: [left === 0 ? "This event is full." : `Only ${left} place${left === 1 ? "" : "s"} left.`] },
    );
  }
}

export async function getEvent(ctx: Ctx, id: string) {
  requireView(ctx);
  return ctx.run(async (tx) => {
    const e = await loadEvent(tx, ctx.orgId, id);
    const registrations = await tx
      .select({
        id: eventRegistrations.id,
        personId: people.id,
        firstName: people.firstName,
        lastName: people.lastName,
        phone: people.phone,
        email: people.email,
        status: eventRegistrations.status,
        guests: eventRegistrations.guests,
        source: eventRegistrations.source,
        ticketCode: eventRegistrations.ticketCode,
        holdUntil: eventRegistrations.holdUntil,
        amountPaidMinor: eventRegistrations.amountPaidMinor,
        createdAt: eventRegistrations.createdAt,
      })
      .from(eventRegistrations)
      .innerJoin(people, eq(people.id, eventRegistrations.personId))
      .where(and(eq(eventRegistrations.eventId, e.id), isNull(people.deletedAt)))
      .orderBy(
        sql`case ${eventRegistrations.status} when 'cancelled' then 3 when 'waitlisted' then 2 when 'pending_payment' then 1 else 0 end`,
        // The waiting list in the order people joined; everyone else by name.
        sql`case when ${eventRegistrations.status} = 'waitlisted' then ${eventRegistrations.createdAt} end`,
        asc(people.firstName),
        asc(people.lastName),
      );
    const now = Date.now();
    const holding = registrations.filter((r) => r.status === "registered" || r.status === "attended" || (r.status === "pending_payment" && r.holdUntil && r.holdUntil.getTime() > now));
    const confirmed = registrations.filter((r) => r.status === "registered" || r.status === "attended");
    return {
      event: e,
      registrations,
      stats: {
        registered: confirmed.length,
        places: holding.reduce((s, r) => s + 1 + r.guests, 0),
        attended: registrations.filter((r) => r.status === "attended").length,
        cancelled: registrations.filter((r) => r.status === "cancelled").length,
        waitlisted: registrations.filter((r) => r.status === "waitlisted").length,
        awaitingPayment: registrations.filter((r) => r.status === "pending_payment").length,
        paidMinor: registrations.reduce((s, r) => s + (r.status !== "cancelled" ? (r.amountPaidMinor ?? 0) : 0), 0),
      },
    };
  });
}

export async function saveEvent(ctx: Ctx, id: string | null, raw: z.input<typeof eventInput>, paystackReady?: (tx: Tx) => Promise<boolean>) {
  ctx.require("events.manage");
  const input = eventInput.parse(raw);
  return ctx.run(async (tx) => {
    if (input.price && !(paystackReady && (await paystackReady(tx)))) {
      throw new ValidationError("To sell tickets, connect your church's Paystack first (Administration → Integrations → Online giving).", { price: ["Connect Paystack to sell tickets"] });
    }
    const { timezone } = await churchCalendar(tx, ctx.orgId);
    const startsAt = zonedToUtc(input.startsAt, timezone);
    if (!startsAt) throw new ValidationError("Choose a valid start date and time.", { startsAt: ["Choose a valid start date and time."] });
    const endsAt = input.endsAt ? zonedToUtc(input.endsAt, timezone) : null;
    if (input.endsAt && !endsAt) throw new ValidationError("Choose a valid end date and time.", { endsAt: ["Choose a valid end date and time."] });
    if (endsAt && endsAt <= startsAt) throw new ValidationError("The event must end after it starts.", { endsAt: ["Must be after the start."] });
    const values = {
      title: input.title,
      description: input.description ?? null,
      startsAt,
      endsAt,
      location: input.location ?? null,
      capacity: input.capacity ?? null,
      isPublic: input.isPublic,
      registrationOpen: input.registrationOpen,
      priceMinor: input.price,
      waitlist: input.waitlist,
    };
    if (id) {
      const e = await loadEvent(tx, ctx.orgId, id, true);
      if (e.priceMinor !== values.priceMinor && (await tx.select({ id: eventRegistrations.id }).from(eventRegistrations).where(and(eq(eventRegistrations.eventId, e.id), ne(eventRegistrations.status, "cancelled"), sql`${eventRegistrations.paymentReference} is not null`)).limit(1)).length) {
        throw new ValidationError("People have already paid for tickets, so the price can't change. Make a new event for a different price.", { price: ["Tickets already sold"] });
      }
      await tx.update(events).set(values).where(and(eq(events.id, e.id), eq(events.organizationId, ctx.orgId)));
      // More places (or no limit) may let people off the waiting list.
      await promoteWaitlist(tx, ctx.orgId, e.id);
      return e.id;
    }
    const [e] = await tx.insert(events).values({ ...values, organizationId: ctx.orgId, createdById: ctx.userId }).returning({ id: events.id });
    await audit(tx, ctx, { action: "event.created", summary: `Created event "${input.title}"`, resourceType: "event", resourceId: e!.id });
    return e!.id;
  });
}

export async function archiveEvent(ctx: Ctx, id: string) {
  ctx.require("events.manage");
  await ctx.run(async (tx) => {
    const e = await loadEvent(tx, ctx.orgId, id);
    await tx.update(events).set({ deletedAt: new Date() }).where(and(eq(events.id, e.id), eq(events.organizationId, ctx.orgId)));
    await audit(tx, ctx, { action: "event.deleted", summary: `Deleted event "${e.title}"`, resourceType: "event", resourceId: e.id });
  });
}

export type RegistrationOutcome = { id: string; already: boolean; status: "registered" | "attended" | "waitlisted" | "pending_payment"; ticketCode: string };

/**
 * Registers someone, or puts them on the waiting list when the event is full and has one.
 * Paid events from the public form or member app wait for payment (holding their places);
 * the team registering someone directly ("manual") confirms them straight away.
 */
async function insertRegistration(
  tx: Tx,
  ctx: Ctx,
  e: { id: string; title: string; capacity: number | null; priceMinor: number | null; waitlist: boolean },
  personId: string,
  guests: number,
  source: "manual" | "public_form" | "qr" | "event",
): Promise<RegistrationOutcome> {
  const [existing] = await tx
    .select()
    .from(eventRegistrations)
    .where(and(eq(eventRegistrations.eventId, e.id), eq(eventRegistrations.personId, personId)))
    .limit(1);
  const live = existing && (existing.status === "registered" || existing.status === "attended" || existing.status === "waitlisted" || (existing.status === "pending_payment" && existing.holdUntil && existing.holdUntil > new Date()));
  if (existing && live) return { id: existing.id, already: true, status: existing.status as RegistrationOutcome["status"], ticketCode: existing.ticketCode! };
  const used = await placesUsed(tx, e.id, existing?.id);
  const paid = !!e.priceMinor && source !== "manual";
  let status: RegistrationOutcome["status"];
  if (fits(e, used, 1 + guests)) status = paid ? "pending_payment" : "registered";
  else if (e.waitlist && source !== "manual") status = "waitlisted";
  else {
    assertCapacity(e, used, 1 + guests);
    status = "registered";
  }
  const holdUntil = status === "pending_payment" ? new Date(Date.now() + CHECKOUT_HOLD_MINUTES * 60_000) : null;
  let regId: string;
  let ticketCode: string;
  if (existing) {
    ticketCode = existing.ticketCode ?? newTicketCode();
    // A fresh payment attempt gets a fresh reference (set when payment starts).
    await tx.update(eventRegistrations).set({ status, guests, holdUntil, ticketCode, paymentReference: null, createdAt: status === "waitlisted" ? new Date() : existing.createdAt }).where(eq(eventRegistrations.id, existing.id));
    regId = existing.id;
  } else {
    let row: { id: string; ticketCode: string | null } | undefined;
    for (let attempt = 0; !row && attempt < 5; attempt++) {
      [row] = await tx
        .insert(eventRegistrations)
        .values({ organizationId: ctx.orgId, eventId: e.id, personId, guests, source, status, holdUntil, ticketCode: newTicketCode() })
        .onConflictDoNothing({ target: [eventRegistrations.organizationId, eventRegistrations.ticketCode] })
        .returning({ id: eventRegistrations.id, ticketCode: eventRegistrations.ticketCode });
    }
    if (!row) throw new Error("Couldn't make a ticket code");
    regId = row.id;
    ticketCode = row.ticketCode!;
  }
  const summary = status === "waitlisted" ? `Joined the waiting list for ${e.title}` : status === "pending_payment" ? `Started registering for ${e.title}` : `Registered for ${e.title}`;
  await recordActivity(tx, ctx, { personId, type: "event.registered", summary, permission: "people.view", resourceType: "event", resourceId: e.id });
  return { id: regId, already: false, status, ticketCode };
}

/**
 * Moves people up from the waiting list, in the order they joined, while their party fits. Free events
 * confirm them; paid events hold their places for a day while they pay. Each is told with a link.
 */
export async function promoteWaitlist(tx: Tx, orgId: string, eventId: string) {
  const e = await loadEvent(tx, orgId, eventId, true);
  if ((e.endsAt ?? e.startsAt) < new Date()) return 0;
  const waiting = await tx
    .select({ id: eventRegistrations.id, guests: eventRegistrations.guests, ticketCode: eventRegistrations.ticketCode, person: { id: people.id, firstName: people.firstName, lastName: people.lastName, preferredName: people.preferredName, phone: people.phone, email: people.email } })
    .from(eventRegistrations)
    .innerJoin(people, eq(people.id, eventRegistrations.personId))
    .where(and(eq(eventRegistrations.eventId, e.id), eq(eventRegistrations.status, "waitlisted"), isNull(people.deletedAt)))
    .orderBy(asc(eventRegistrations.createdAt));
  if (!waiting.length) return 0;
  let used = await placesUsed(tx, e.id);
  const moved: typeof waiting = [];
  for (const w of waiting) {
    if (!fits(e, used, 1 + w.guests)) continue;
    used += 1 + w.guests;
    const paid = !!e.priceMinor;
    await tx
      .update(eventRegistrations)
      .set({ status: paid ? "pending_payment" : "registered", holdUntil: paid ? new Date(Date.now() + OFFER_HOLD_HOURS * 3_600_000) : null, paymentReference: null })
      .where(eq(eventRegistrations.id, w.id));
    moved.push(w);
  }
  if (moved.length) {
    const [org] = await tx.select({ slug: organizations.slug }).from(organizations).where(eq(organizations.id, orgId));
    const { timezone } = await churchCalendar(tx, orgId);
    const when = new Intl.DateTimeFormat("en-GB", { timeZone: timezone, weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit" }).format(e.startsAt);
    for (const w of moved) {
      const link = appUrl(`/c/${org!.slug}/ticket/${w.ticketCode}`);
      const body = e.priceMinor
        ? `Hi {{first_name}}, good news: a place has opened up for ${e.title} (${when}). It's held for you for ${OFFER_HOLD_HOURS} hours. Pay for your ticket here: ${link}`
        : `Hi {{first_name}}, good news: a place has opened up for ${e.title} (${when}), and it's yours. Your ticket: ${link}`;
      await tellPerson(tx, orgId, w.person, body, `A place for you at ${e.title}`);
    }
  }
  return moved.length;
}

/** Sends an event message by WhatsApp (or SMS fallback) if they have a phone, else email. Never fails the caller. */
export async function tellPerson(tx: Tx, orgId: string, person: { id: string; phone: string | null; email: string | null }, body: string, subject: string) {
  const channel = person.phone ? "whatsapp" : person.email ? "email" : null;
  if (!channel) return false;
  try {
    const m = await sendMessage(systemCtx(orgId), { personId: person.id, channel, body, subject }, tx);
    return m.status !== "not_sent";
  } catch {
    return false;
  }
}

/** Staff register people from the directory. */
export async function addRegistrations(ctx: Ctx, eventId: string, personIds: string[], guests = 0) {
  ctx.require("events.manage");
  if (!ctx.can("people.view")) throw new ForbiddenError();
  const g = z.coerce.number().int().min(0, "Guests can't be negative").max(20, "Up to 20 guests").parse(guests);
  const ids = [...new Set(personIds)].filter((v) => uuid.safeParse(v).success);
  if (ids.length === 0) throw new ValidationError("Choose someone to register.");
  return ctx.run(async (tx) => {
    const e = await loadEvent(tx, ctx.orgId, eventId, true);
    const valid = await tx
      .select({ id: people.id })
      .from(people)
      .where(and(eq(people.organizationId, ctx.orgId), inArray(people.id, ids), isNull(people.deletedAt)));
    if (valid.length === 0) throw new NotFoundError("We couldn't find those people.");
    let added = 0;
    for (const v of valid) if (!(await insertRegistration(tx, ctx, e, v.id, g, "manual")).already) added++;
    return added;
  });
}

/** Check-in / cancel. Marking someone attended also records event attendance on their profile. */
export async function setRegistrationStatus(ctx: Ctx, registrationId: string, status: "registered" | "attended" | "cancelled") {
  ctx.require("events.manage");
  const s = z.enum(["registered", "attended", "cancelled"]).parse(status);
  if (!uuid.safeParse(registrationId).success) throw new NotFoundError("We couldn't find that registration.");
  return ctx.run(async (tx) => {
    const [r] = await tx
      .select()
      .from(eventRegistrations)
      .where(and(eq(eventRegistrations.id, registrationId), eq(eventRegistrations.organizationId, ctx.orgId)))
      .limit(1);
    if (!r) throw new NotFoundError("We couldn't find that registration.");
    const e = await loadEvent(tx, ctx.orgId, r.eventId, true);
    const held = r.status === "registered" || r.status === "attended" || (r.status === "pending_payment" && !!r.holdUntil && r.holdUntil > new Date());
    if (!held && s !== "cancelled") assertCapacity(e, await placesUsed(tx, e.id, r.id), 1 + r.guests);
    await tx.update(eventRegistrations).set({ status: s, holdUntil: null }).where(eq(eventRegistrations.id, r.id));
    if (s === "cancelled") await promoteWaitlist(tx, ctx.orgId, e.id);
    if (s === "attended" && r.status !== "attended") {
      const { timezone } = await churchCalendar(tx, ctx.orgId);
      await tx
        .insert(attendance)
        .values({ organizationId: ctx.orgId, personId: r.personId, kind: "event", eventId: e.id, date: todayIn(timezone, e.startsAt), recordedById: ctx.userId })
        .onConflictDoNothing();
      await recordActivity(tx, ctx, { personId: r.personId, type: "event.attended", summary: `Attended ${e.title}`, permission: "people.view", resourceType: "event_attendance", resourceId: e.id, occurredAt: e.startsAt });
    } else if (s !== "attended" && r.status === "attended") {
      await tx.delete(attendance).where(and(eq(attendance.eventId, e.id), eq(attendance.personId, r.personId)));
      await tx
        .delete(activities)
        .where(and(eq(activities.organizationId, ctx.orgId), eq(activities.personId, r.personId), eq(activities.resourceType, "event_attendance"), eq(activities.resourceId, e.id)));
    }
    return s;
  });
}

/* ─────────────────────────── Public pages ─────────────────────────── */

/** Upcoming public events (for the church's public page; call with systemCtx). */
export async function listPublicEvents(ctx: Ctx) {
  return ctx.run((tx) =>
    tx
      .select({
        id: events.id,
        title: events.title,
        description: events.description,
        startsAt: events.startsAt,
        endsAt: events.endsAt,
        location: events.location,
        capacity: events.capacity,
        registrationOpen: events.registrationOpen,
        places: placesTaken,
        priceMinor: events.priceMinor,
        currency: events.currency,
        waitlist: events.waitlist,
      })
      .from(events)
      .where(and(eq(events.organizationId, ctx.orgId), isNull(events.deletedAt), eq(events.isPublic, true), sql`${endOf} >= now()`))
      .orderBy(asc(events.startsAt))
      .limit(50),
  );
}

export async function getPublicEvent(ctx: Ctx, id: string) {
  if (!uuid.safeParse(id).success) return null;
  return ctx.run(async (tx) => {
    const [e] = await tx
      .select({
        id: events.id,
        title: events.title,
        description: events.description,
        startsAt: events.startsAt,
        endsAt: events.endsAt,
        location: events.location,
        capacity: events.capacity,
        registrationOpen: events.registrationOpen,
        places: placesTaken,
        priceMinor: events.priceMinor,
        currency: events.currency,
        waitlist: events.waitlist,
      })
      .from(events)
      .where(and(eq(events.id, id), eq(events.organizationId, ctx.orgId), isNull(events.deletedAt), eq(events.isPublic, true)))
      .limit(1);
    return e ?? null;
  });
}

export const publicRegistrationInput = z
  .object({
    firstName: z.string().trim().min(1, "Please tell us your first name").max(80),
    lastName: z.string().trim().max(80),
    phone: phoneSchema,
    email: personInput.shape.email,
    guests: z.coerce.number().int().min(0, "Guests can't be negative").max(10, "You can bring up to 10 guests"),
    whatsappOptIn: z.boolean().default(false),
  })
  .superRefine((v, c) => {
    if (!v.phone && !v.email) c.addIssue({ code: "custom", path: ["phone"], message: "Leave a phone number or email so we can confirm your place" });
  });

/**
 * Public registration: finds the person by email/phone or creates them as a
 * visitor (which starts their follow-up journey), then registers them.
 */
export async function registerPublic(ctx: Ctx, eventId: string, raw: z.input<typeof publicRegistrationInput>, tx: Tx) {
  const input = publicRegistrationInput.parse(raw);
  const e = await loadEvent(tx, ctx.orgId, eventId, true);
  if (!e.isPublic) throw new NotFoundError("We couldn't find that event.");
  if (!e.registrationOpen) throw new ValidationError("Registration for this event is closed.");
  if ((e.endsAt ?? e.startsAt) < new Date()) throw new ValidationError("This event has already taken place.");
  const email = input.email ?? null;
  const phone = input.phone ?? null;
  const [match] = await tx
    .select({ id: people.id })
    .from(people)
    .where(
      and(
        eq(people.organizationId, ctx.orgId),
        isNull(people.deletedAt),
        or(email ? eq(people.email, email) : sql`false`, phone ? eq(people.phone, phone) : sql`false`),
      ),
    )
    .limit(1);
  if (e.priceMinor && !email) throw new ValidationError("Leave your email so we can send your ticket and receipt.", { email: ["Needed for paid tickets"] });
  // Check capacity before creating anyone, so a full event (with no waiting list) doesn't create visitors.
  if (!e.waitlist) {
    const [existingReg] = match
      ? await tx
          .select({ id: eventRegistrations.id })
          .from(eventRegistrations)
          .where(and(eq(eventRegistrations.eventId, e.id), eq(eventRegistrations.personId, match.id), holdsPlace))
      : [];
    if (!existingReg) assertCapacity(e, await placesUsed(tx, e.id), 1 + input.guests);
  }
  let personId = match?.id;
  let isNew = false;
  if (!personId) {
    const v = await createVisitor(
      ctx,
      {
        firstName: input.firstName,
        lastName: input.lastName,
        email: email ?? "",
        phone: phone ?? "",
        source: "event",
        howHeard: `Registered for ${e.title}`.slice(0, 200),
        wantsContact: true,
        whatsappOptIn: input.whatsappOptIn,
      },
      tx,
    );
    personId = v.personId;
    isNew = true;
  }
  const r = await insertRegistration(tx, ctx, e, personId, input.guests, "public_form");
  return { personId, already: r.already, isNew, title: e.title, status: r.status, ticketCode: r.ticketCode, registrationId: r.id };
}

/** A signed-in member registers themselves (member app). Same rules as the public form. */
export async function registerMember(orgId: string, eventId: string, personId: string, guests: number) {
  const ctx = systemCtx(orgId);
  if (!Number.isInteger(guests) || guests < 0 || guests > 20) throw new ValidationError("Choose how many guests are coming with you (up to 20).");
  return ctx.run(async (tx) => {
    const e = await loadEvent(tx, orgId, eventId, true);
    if (!e.isPublic) throw new NotFoundError("We couldn't find that event.");
    if (!e.registrationOpen) throw new ValidationError("Registration for this event is closed.");
    if ((e.endsAt ?? e.startsAt) < new Date()) throw new ValidationError("This event has already taken place.");
    if (e.priceMinor) throw new ValidationError("This event has paid tickets. Get yours on the church's event page.");
    return insertRegistration(tx, ctx, e, personId, guests, "public_form");
  });
}

/** A signed-in member cancels their own registration. */
export async function cancelMemberRegistration(orgId: string, eventId: string, personId: string) {
  await runInTenant(orgId, null, async (tx) => {
    ensureId(eventId);
    const [r] = await tx
      .update(eventRegistrations)
      .set({ status: "cancelled", holdUntil: null })
      .where(and(eq(eventRegistrations.eventId, eventId), eq(eventRegistrations.personId, personId), eq(eventRegistrations.organizationId, orgId), inArray(eventRegistrations.status, ["registered", "waitlisted", "pending_payment"])))
      .returning({ id: eventRegistrations.id });
    if (r) await promoteWaitlist(tx, orgId, eventId);
  });
}
