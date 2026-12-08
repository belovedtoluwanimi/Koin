import "server-only";
import { and, asc, desc, eq, inArray, isNull, ne, or, sql } from "drizzle-orm";
import { z } from "zod";
import { todayIn, zonedToUtc } from "@/lib/dates";
import { systemCtx, type Ctx } from "@/server/authz/context";
import { runInTenant, type Tx } from "@/server/db";
import { q } from "@/server/db/sql";
import { activities, attendance, eventRegistrations, events, people } from "@/server/db/schema";
import { ForbiddenError, NotFoundError, ValidationError } from "@/server/errors";
import { recordActivity } from "./activity";
import { audit } from "./audit";
import { churchCalendar } from "./calendar";
import { createVisitor } from "./followup";
import { personInput, phoneSchema } from "./people";

/**
 * Events with registration. Staff manage events in the workspace; public
 * events can be registered for at /c/[slug]/events. Capacity counts each
 * registrant plus their guests, and is enforced under a row lock.
 */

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
});

/** Places taken: registrants plus guests, excluding cancellations. */
const placesTaken = sql<number>`(select coalesce(sum(1 + ${q(eventRegistrations.guests)}), 0)::int from ${eventRegistrations} where ${q(eventRegistrations.eventId)} = ${q(events.id)} and ${q(eventRegistrations.status)} <> 'cancelled')`;
const registeredCount = sql<number>`(select count(*)::int from ${eventRegistrations} where ${q(eventRegistrations.eventId)} = ${q(events.id)} and ${q(eventRegistrations.status)} <> 'cancelled')`;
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
      })
      .from(events)
      .where(and(eq(events.organizationId, ctx.orgId), isNull(events.deletedAt), scope === "upcoming" ? sql`${endOf} >= now()` : sql`${endOf} < now()`))
      .orderBy(scope === "upcoming" ? asc(events.startsAt) : desc(events.startsAt))
      .limit(100),
  );
}

async function loadEvent(tx: Tx, orgId: string, id: string, lock = false) {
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

async function placesUsed(tx: Tx, eventId: string, exceptRegistration?: string) {
  const [r] = await tx
    .select({ n: sql<number>`coalesce(sum(1 + ${eventRegistrations.guests}), 0)::int` })
    .from(eventRegistrations)
    .where(
      and(
        eq(eventRegistrations.eventId, eventId),
        ne(eventRegistrations.status, "cancelled"),
        exceptRegistration ? ne(eventRegistrations.id, exceptRegistration) : undefined,
      ),
    );
  return r?.n ?? 0;
}

function assertCapacity(e: { capacity: number | null }, used: number, wanted: number) {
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
        createdAt: eventRegistrations.createdAt,
      })
      .from(eventRegistrations)
      .innerJoin(people, eq(people.id, eventRegistrations.personId))
      .where(and(eq(eventRegistrations.eventId, e.id), isNull(people.deletedAt)))
      .orderBy(sql`case ${eventRegistrations.status} when 'cancelled' then 1 else 0 end`, asc(people.firstName), asc(people.lastName));
    const active = registrations.filter((r) => r.status !== "cancelled");
    return {
      event: e,
      registrations,
      stats: {
        registered: active.length,
        places: active.reduce((s, r) => s + 1 + r.guests, 0),
        attended: registrations.filter((r) => r.status === "attended").length,
        cancelled: registrations.length - active.length,
      },
    };
  });
}

export async function saveEvent(ctx: Ctx, id: string | null, raw: z.input<typeof eventInput>) {
  ctx.require("events.manage");
  const input = eventInput.parse(raw);
  return ctx.run(async (tx) => {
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
    };
    if (id) {
      const e = await loadEvent(tx, ctx.orgId, id);
      await tx.update(events).set(values).where(and(eq(events.id, e.id), eq(events.organizationId, ctx.orgId)));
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

async function insertRegistration(
  tx: Tx,
  ctx: Ctx,
  e: { id: string; title: string; capacity: number | null },
  personId: string,
  guests: number,
  source: "manual" | "public_form" | "qr" | "event",
) {
  const [existing] = await tx
    .select()
    .from(eventRegistrations)
    .where(and(eq(eventRegistrations.eventId, e.id), eq(eventRegistrations.personId, personId)))
    .limit(1);
  if (existing && existing.status !== "cancelled") return { id: existing.id, already: true };
  assertCapacity(e, await placesUsed(tx, e.id), 1 + guests);
  let regId: string;
  if (existing) {
    await tx.update(eventRegistrations).set({ status: "registered", guests }).where(eq(eventRegistrations.id, existing.id));
    regId = existing.id;
  } else {
    const [r] = await tx
      .insert(eventRegistrations)
      .values({ organizationId: ctx.orgId, eventId: e.id, personId, guests, source })
      .returning({ id: eventRegistrations.id });
    regId = r!.id;
  }
  await recordActivity(tx, ctx, { personId, type: "event.registered", summary: `Registered for ${e.title}`, permission: "people.view", resourceType: "event", resourceId: e.id });
  return { id: regId, already: false };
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
    if (r.status === "cancelled" && s !== "cancelled") assertCapacity(e, await placesUsed(tx, e.id, r.id), 1 + r.guests);
    await tx.update(eventRegistrations).set({ status: s }).where(eq(eventRegistrations.id, r.id));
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
  // Check capacity before creating anyone, so a full event doesn't create visitors.
  const [existingReg] = match
    ? await tx
        .select({ status: eventRegistrations.status })
        .from(eventRegistrations)
        .where(and(eq(eventRegistrations.eventId, e.id), eq(eventRegistrations.personId, match.id)))
    : [];
  if (existingReg && existingReg.status !== "cancelled") return { personId: match!.id, already: true, isNew: false, title: e.title };
  assertCapacity(e, await placesUsed(tx, e.id), 1 + input.guests);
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
  return { personId, already: r.already, isNew, title: e.title };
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
    return insertRegistration(tx, ctx, e, personId, guests, "public_form");
  });
}

/** A signed-in member cancels their own registration. */
export async function cancelMemberRegistration(orgId: string, eventId: string, personId: string) {
  await runInTenant(orgId, null, async (tx) => {
    ensureId(eventId);
    await tx
      .update(eventRegistrations)
      .set({ status: "cancelled" })
      .where(and(eq(eventRegistrations.eventId, eventId), eq(eventRegistrations.personId, personId), eq(eventRegistrations.organizationId, orgId), eq(eventRegistrations.status, "registered")));
  });
}
