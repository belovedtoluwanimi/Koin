import "server-only";
import { randomBytes } from "node:crypto";
import { and, eq, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { addDays, zonedToUtc } from "@/lib/dates";
import { systemCtx, type Ctx } from "@/server/authz/context";
import { runInTenant, type Tx } from "@/server/db";
import { attendance, people, serviceOccurrences, services } from "@/server/db/schema";
import { NotFoundError, ValidationError } from "@/server/errors";
import { markPresent } from "./attendance";
import { audit } from "./audit";
import { churchCalendar } from "./calendar";
import { CHECKIN_HOW_HEARD, createVisitor } from "./followup";
import { phoneSchema } from "./people";

/**
 * Self check-in at a service. Leaders open it for one service on one day; the
 * QR link carries a random token, and stops working when check-in closes (the
 * end of that day in the church's time zone, or sooner if a leader closes it).
 * Members type their phone number; visitors fill in a short form.
 */

const TOKEN = /^[A-Za-z0-9_-]{20,40}$/;
const uuid = z.uuid();

async function loadForTeam(tx: Tx, ctx: Ctx, occurrenceId: string) {
  if (!uuid.safeParse(occurrenceId).success) throw new NotFoundError("We couldn't find that service.");
  const [o] = await tx
    .select()
    .from(serviceOccurrences)
    .where(and(eq(serviceOccurrences.id, occurrenceId), eq(serviceOccurrences.organizationId, ctx.orgId)));
  if (!o) throw new NotFoundError("We couldn't find that service.");
  return o;
}

export function checkinIsOpen(o: { checkinToken: string | null; checkinUntil: Date | null }, now = new Date()) {
  return !!o.checkinToken && !!o.checkinUntil && o.checkinUntil > now;
}

/** Opens check-in until the end of the service's day. Reuses the same link if it was opened before. */
export async function openCheckin(ctx: Ctx, occurrenceId: string) {
  ctx.require("attendance.record");
  return ctx.run(async (tx) => {
    const o = await loadForTeam(tx, ctx, occurrenceId);
    const cal = await churchCalendar(tx, ctx.orgId);
    if (o.date < cal.today) throw new ValidationError("Check-in only works on the day of the service.");
    const until = zonedToUtc(`${addDays(o.date, 1)}T00:00`, cal.timezone) ?? new Date(`${addDays(o.date, 1)}T00:00:00Z`);
    const token = o.checkinToken ?? randomBytes(18).toString("base64url");
    await tx.update(serviceOccurrences).set({ checkinToken: token, checkinUntil: until }).where(eq(serviceOccurrences.id, o.id));
    await audit(tx, ctx, { action: "attendance.checkin_opened", summary: `Opened self check-in for ${o.date}`, resourceType: "service_occurrence", resourceId: o.id });
    return { token, until };
  });
}

export async function closeCheckin(ctx: Ctx, occurrenceId: string) {
  ctx.require("attendance.record");
  await ctx.run(async (tx) => {
    const o = await loadForTeam(tx, ctx, occurrenceId);
    await tx.update(serviceOccurrences).set({ checkinUntil: new Date() }).where(eq(serviceOccurrences.id, o.id));
  });
}

/** Check-in state for the team: open or not, the link token, and how many people checked themselves in. */
export async function checkinStatus(ctx: Ctx, occurrenceId: string) {
  return ctx.run(async (tx) => {
    const o = await loadForTeam(tx, ctx, occurrenceId);
    const cal = await churchCalendar(tx, ctx.orgId);
    const [n] = await tx
      .select({ n: sql<number>`count(*)::int` })
      .from(attendance)
      .where(and(eq(attendance.organizationId, ctx.orgId), eq(attendance.occurrenceId, o.id), isNull(attendance.recordedById)));
    const open = checkinIsOpen(o);
    return {
      open,
      token: open ? o.checkinToken : null,
      selfCount: n?.n ?? 0,
      isPast: o.date < cal.today,
    };
  });
}

/* ─────────────────────────── Public side ─────────────────────────── */

type OpenCheckin = { id: string; date: string; serviceName: string };

/** The open check-in for this church and token, or null (wrong, old or closed link). */
async function openFor(tx: Tx, orgId: string, token: string): Promise<OpenCheckin | null> {
  if (!TOKEN.test(token)) return null;
  const [o] = await tx
    .select({ id: serviceOccurrences.id, date: serviceOccurrences.date, token: serviceOccurrences.checkinToken, until: serviceOccurrences.checkinUntil, serviceName: services.name })
    .from(serviceOccurrences)
    .innerJoin(services, eq(services.id, serviceOccurrences.serviceId))
    .where(and(eq(serviceOccurrences.organizationId, orgId), eq(serviceOccurrences.checkinToken, token)));
  if (!o || !checkinIsOpen({ checkinToken: o.token, checkinUntil: o.until })) return null;
  return { id: o.id, date: o.date, serviceName: o.serviceName };
}

export async function publicCheckin(orgId: string, token: string) {
  return runInTenant(orgId, null, (tx) => openFor(tx, orgId, token));
}

const lastDigits = (phone: string) => phone.replace(/\D/g, "").slice(-10);

/** People with this phone number. Only first names leave the server. */
async function householdByPhone(tx: Tx, orgId: string, occurrenceId: string, phone: string) {
  const digits = lastDigits(phone);
  if (digits.length < 7) return [];
  return tx
    .select({
      id: people.id,
      firstName: sql<string>`coalesce(nullif(${people.preferredName}, ''), ${people.firstName})`,
      already: sql<boolean>`exists (select 1 from ${attendance} a where a.occurrence_id = ${occurrenceId} and a.person_id = "people"."id")`,
    })
    .from(people)
    .where(
      and(
        eq(people.organizationId, orgId),
        isNull(people.deletedAt),
        sql`right(regexp_replace(coalesce(${people.phone}, ''), '\\D', '', 'g'), 10) = ${digits}`,
      ),
    )
    .orderBy(people.firstName)
    .limit(8);
}

export type CheckinResult =
  | { kind: "checked_in"; names: string[]; already: boolean; service: string }
  | { kind: "choose"; people: { id: string; firstName: string; already: boolean }[] }
  | { kind: "unknown" };

/**
 * Step one: a phone number. One person with that number is checked in at
 * once; a shared family number asks who's here; an unknown number offers
 * the first-time form.
 */
export async function checkInByPhone(orgId: string, token: string, rawPhone: string): Promise<CheckinResult> {
  const phone = phoneSchema.parse(rawPhone);
  if (!phone) throw new ValidationError("Enter your phone number.", { phone: ["Enter your phone number"] });
  return runInTenant(orgId, null, async (tx) => {
    const occ = await openFor(tx, orgId, token);
    if (!occ) throw new NotFoundError("Check-in for this service has closed.");
    const found = await householdByPhone(tx, orgId, occ.id, phone);
    if (found.length === 0) return { kind: "unknown" };
    if (found.length > 1) return { kind: "choose", people: found };
    const [p] = found;
    if (!p!.already) await markPresent(tx, systemCtx(orgId), occ, [p!.id]);
    return { kind: "checked_in", names: [p!.firstName], already: p!.already, service: occ.serviceName };
  });
}

/** Step two for a shared number: the people ticked. Only people with that number can be checked in. */
export async function checkInPeople(orgId: string, token: string, rawPhone: string, personIds: string[]): Promise<CheckinResult> {
  const phone = phoneSchema.parse(rawPhone);
  if (!phone) throw new ValidationError("Enter your phone number.");
  if (personIds.length === 0) throw new ValidationError("Tick who's here today.");
  return runInTenant(orgId, null, async (tx) => {
    const occ = await openFor(tx, orgId, token);
    if (!occ) throw new NotFoundError("Check-in for this service has closed.");
    const household = await householdByPhone(tx, orgId, occ.id, phone);
    const chosen = household.filter((p) => personIds.includes(p.id));
    if (chosen.length === 0) throw new ValidationError("Tick who's here today.");
    await markPresent(tx, systemCtx(orgId), occ, chosen.filter((p) => !p.already).map((p) => p.id));
    return { kind: "checked_in", names: chosen.map((p) => p.firstName), already: chosen.every((p) => p.already), service: occ.serviceName };
  });
}

export const firstTimeInput = z.object({
  firstName: z.string().trim().min(1, "Please tell us your first name").max(80),
  lastName: z.string().trim().max(80),
  phone: phoneSchema,
  email: z
    .string()
    .trim()
    .toLowerCase()
    .max(200)
    .refine((v) => v === "" || z.email().safeParse(v).success, "Enter a valid email address"),
  whatsappOptIn: z.boolean(),
});

/** A first-timer: added as a visitor (follow-up starts) and checked in. */
export async function checkInFirstTimer(orgId: string, token: string, raw: z.input<typeof firstTimeInput>): Promise<CheckinResult> {
  const input = firstTimeInput.parse(raw);
  return runInTenant(orgId, null, async (tx) => {
    const occ = await openFor(tx, orgId, token);
    if (!occ) throw new NotFoundError("Check-in for this service has closed.");
    const ctx = systemCtx(orgId);
    const v = await createVisitor(
      ctx,
      {
        firstName: input.firstName,
        lastName: input.lastName,
        phone: input.phone ?? "",
        email: input.email,
        visitDate: occ.date,
        source: "qr",
        howHeard: CHECKIN_HOW_HEARD,
        whatsappOptIn: input.whatsappOptIn,
      },
      tx,
    );
    await markPresent(tx, ctx, occ, [v.personId]);
    return { kind: "checked_in", names: [input.firstName], already: false, service: occ.serviceName };
  });
}
