import "server-only";
import { and, asc, desc, eq, isNull, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { addDays, lastWeekday } from "@/lib/dates";
import type { Ctx } from "@/server/authz/context";
import type { Tx } from "@/server/db";
import { q } from "@/server/db/sql";
import { activities, attendance, groupMembers, groups, organizationSettings, people, serviceOccurrences, services } from "@/server/db/schema";
import { ForbiddenError, NotFoundError } from "@/server/errors";
import { recordActivity } from "./activity";
import { audit } from "./audit";
import { churchCalendar } from "./calendar";

/**
 * Sunday services: recurring services ("First Service", Sundays 08:00), one
 * occurrence per service per date with the ushers' headcount, and a
 * person-level roll-call stored in `attendance` (kind = service, occurrence_id).
 */

const uuid = z.uuid();
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a valid date").refine((v) => !Number.isNaN(Date.parse(v)), "Choose a valid date");

function requireView(ctx: Ctx) {
  if (!ctx.can("attendance.view") && !ctx.can("attendance.record")) throw new ForbiddenError();
}

/* ─────────────────────────── Services ─────────────────────────── */

export const serviceInput = z.object({
  name: z.string().trim().min(2, "Name the service, e.g. First Service").max(60),
  weekday: z.coerce.number().int().min(0).max(6).default(0),
  time: z
    .string()
    .trim()
    .refine((v) => v === "" || /^([01]\d|2[0-3]):[0-5]\d$/.test(v), "Use a time like 08:00")
    .transform((v) => v || null)
    .nullish(),
  isActive: z.boolean().default(true),
});

export async function listServices(ctx: Ctx) {
  requireView(ctx);
  return ctx.run((tx) =>
    tx
      .select()
      .from(services)
      .where(eq(services.organizationId, ctx.orgId))
      .orderBy(desc(services.isActive), asc(services.weekday), asc(services.time), asc(services.name)),
  );
}

export async function saveService(ctx: Ctx, id: string | null, raw: z.input<typeof serviceInput>) {
  ctx.require("attendance.record");
  const input = serviceInput.parse(raw);
  return ctx.run(async (tx) => {
    if (id) {
      if (!uuid.safeParse(id).success) throw new NotFoundError("We couldn't find that service.");
      const [s] = await tx
        .update(services)
        .set(input)
        .where(and(eq(services.id, id), eq(services.organizationId, ctx.orgId)))
        .returning({ id: services.id });
      if (!s) throw new NotFoundError("We couldn't find that service.");
      return s.id;
    }
    const [s] = await tx.insert(services).values({ ...input, organizationId: ctx.orgId }).returning({ id: services.id });
    await audit(tx, ctx, { action: "service.created", summary: `Added service "${input.name}"`, resourceType: "service", resourceId: s!.id });
    return s!.id;
  });
}

/* ─────────────────────────── Occurrences ─────────────────────────── */

const marked = sql<number>`(select count(*)::int from ${attendance} where ${q(attendance.occurrenceId)} = ${q(serviceOccurrences.id)})`;

export async function listOccurrences(ctx: Ctx, limit = 30) {
  requireView(ctx);
  return ctx.run((tx) =>
    tx
      .select({
        id: serviceOccurrences.id,
        date: serviceOccurrences.date,
        serviceId: services.id,
        serviceName: services.name,
        time: services.time,
        men: serviceOccurrences.men,
        women: serviceOccurrences.women,
        children: serviceOccurrences.children,
        firstTimers: serviceOccurrences.firstTimers,
        marked,
      })
      .from(serviceOccurrences)
      .innerJoin(services, eq(services.id, serviceOccurrences.serviceId))
      .where(eq(serviceOccurrences.organizationId, ctx.orgId))
      .orderBy(desc(serviceOccurrences.date), asc(services.time), asc(services.name))
      .limit(Math.min(limit, 200)),
  );
}

/** Attendance for one occurrence: the larger of the usher headcount and the roll-call. */
export const occurrenceTotal = (o: { men: number; women: number; children: number; marked: number }) =>
  Math.max(o.men + o.women + o.children, o.marked);

export type WeekPoint = { date: string; total: number; firstTimers: number; marked: number };

/** Weekly totals (week = the Sunday on or before each occurrence) for the last `weeks` weeks, oldest first. */
export async function attendanceTrend(ctx: Ctx, weeks = 13, tx?: Tx) {
  requireView(ctx);
  const exec = async (t: Tx) => {
    const cal = await churchCalendar(t, ctx.orgId);
    const end = lastWeekday(cal.today, 0);
    const start = addDays(end, -(weeks - 1) * 7);
    const rows = await t.execute<{ week: string; total: number; first_timers: number; marked: number }>(sql`
      select to_char(o.date - extract(dow from o.date)::int, 'YYYY-MM-DD') as week,
             sum(greatest(o.men + o.women + o.children, m.n))::int as total,
             sum(o.first_timers)::int as first_timers,
             sum(m.n)::int as marked
      from service_occurrences o
      cross join lateral (select count(*)::int as n from attendance a where a.occurrence_id = o.id) m
      where o.organization_id = ${ctx.orgId} and o.date >= ${start}::date and o.date <= ${addDays(end, 6)}::date
      group by 1`);
    const byWeek = new Map(rows.map((r) => [r.week, r]));
    const points: WeekPoint[] = [];
    for (let i = 0; i < weeks; i++) {
      const date = addDays(start, i * 7);
      const r = byWeek.get(date);
      points.push({ date, total: Number(r?.total ?? 0), firstTimers: Number(r?.first_timers ?? 0), marked: Number(r?.marked ?? 0) });
    }
    return { weeks: points, today: cal.today, thisSunday: end };
  };
  return tx ? exec(tx) : ctx.run(exec);
}

async function loadOccurrence(tx: Tx, ctx: Ctx, id: string) {
  if (!uuid.safeParse(id).success) throw new NotFoundError("We couldn't find that service.");
  const [o] = await tx
    .select({ occurrence: serviceOccurrences, serviceName: services.name, time: services.time })
    .from(serviceOccurrences)
    .innerJoin(services, eq(services.id, serviceOccurrences.serviceId))
    .where(and(eq(serviceOccurrences.id, id), eq(serviceOccurrences.organizationId, ctx.orgId)))
    .limit(1);
  if (!o) throw new NotFoundError("We couldn't find that service.");
  return o;
}

export async function getOccurrence(ctx: Ctx, id: string) {
  requireView(ctx);
  return ctx.run(async (tx) => {
    const o = await loadOccurrence(tx, ctx, id);
    const present = await tx
      .select({ personId: people.id, firstName: people.firstName, lastName: people.lastName, status: people.status, markedAt: attendance.createdAt })
      .from(attendance)
      .innerJoin(people, eq(people.id, attendance.personId))
      .where(and(eq(attendance.occurrenceId, o.occurrence.id), isNull(people.deletedAt)))
      .orderBy(desc(attendance.createdAt));
    return { ...o.occurrence, serviceName: o.serviceName, time: o.time, present };
  });
}

/** Finds or creates the occurrence of a service on a date (idempotent — two ushers opening the same Sunday share it). */
export async function openOccurrence(ctx: Ctx, serviceId: string, date: string) {
  ctx.require("attendance.record");
  const d = isoDate.parse(date);
  if (!uuid.safeParse(serviceId).success) throw new NotFoundError("We couldn't find that service.");
  return ctx.run(async (tx) => {
    const [svc] = await tx
      .select({ id: services.id })
      .from(services)
      .where(and(eq(services.id, serviceId), eq(services.organizationId, ctx.orgId)))
      .limit(1);
    if (!svc) throw new NotFoundError("We couldn't find that service.");
    await tx
      .insert(serviceOccurrences)
      .values({ organizationId: ctx.orgId, serviceId: svc.id, date: d, recordedById: ctx.userId })
      .onConflictDoNothing();
    const [o] = await tx
      .select({ id: serviceOccurrences.id })
      .from(serviceOccurrences)
      .where(and(eq(serviceOccurrences.serviceId, svc.id), eq(serviceOccurrences.date, d)))
      .limit(1);
    return o!.id;
  });
}

/** Everyone who could be at church (not archived, not inactive), for fast on-device search at the door. */
export async function rollCallRoster(ctx: Ctx) {
  ctx.require("attendance.record");
  return ctx.run((tx) =>
    tx
      .select({ id: people.id, firstName: people.firstName, lastName: people.lastName, preferredName: people.preferredName, status: people.status, phone: people.phone })
      .from(people)
      .where(and(eq(people.organizationId, ctx.orgId), isNull(people.deletedAt), ne(people.status, "inactive")))
      .orderBy(asc(people.firstName), asc(people.lastName))
      .limit(10000),
  );
}

async function markPresent(tx: Tx, ctx: Ctx, occ: { id: string; date: string; serviceName: string }, personIds: string[]) {
  if (personIds.length === 0) return [];
  const inserted = await tx
    .insert(attendance)
    .values(personIds.map((personId) => ({ organizationId: ctx.orgId, personId, kind: "service" as const, date: occ.date, occurrenceId: occ.id, recordedById: ctx.userId })))
    .onConflictDoNothing()
    .returning({ personId: attendance.personId });
  for (const r of inserted) {
    await recordActivity(tx, ctx, {
      personId: r.personId,
      type: "attendance",
      summary: `Attended ${occ.serviceName}`,
      permission: "people.view",
      resourceType: "service_occurrence",
      resourceId: occ.id,
      occurredAt: new Date(`${occ.date}T10:00:00Z`),
    });
  }
  return inserted.map((r) => r.personId);
}

/** Tap-to-mark: sets one person present or absent. Returns how many are now marked present. */
export async function setPresence(ctx: Ctx, occurrenceId: string, personId: string, present: boolean) {
  ctx.require("attendance.record");
  if (!uuid.safeParse(personId).success) throw new NotFoundError("We couldn't find that person.");
  return ctx.run(async (tx) => {
    const o = await loadOccurrence(tx, ctx, occurrenceId);
    const occ = { id: o.occurrence.id, date: o.occurrence.date, serviceName: o.serviceName };
    if (present) {
      const [p] = await tx
        .select({ id: people.id })
        .from(people)
        .where(and(eq(people.id, personId), eq(people.organizationId, ctx.orgId), isNull(people.deletedAt)))
        .limit(1);
      if (!p) throw new NotFoundError("We couldn't find that person.");
      await markPresent(tx, ctx, occ, [p.id]);
    } else {
      await tx.delete(attendance).where(and(eq(attendance.occurrenceId, occ.id), eq(attendance.personId, personId)));
      await tx
        .delete(activities)
        .where(
          and(
            eq(activities.organizationId, ctx.orgId),
            eq(activities.personId, personId),
            eq(activities.resourceType, "service_occurrence"),
            eq(activities.resourceId, occ.id),
          ),
        );
    }
    const [n] = await tx.select({ n: sql<number>`count(*)::int` }).from(attendance).where(eq(attendance.occurrenceId, occ.id));
    return n?.n ?? 0;
  });
}

/** "Mark everyone in the Choir present." Returns how many were newly marked. */
export async function markGroupPresent(ctx: Ctx, occurrenceId: string, groupId: string) {
  ctx.require("attendance.record");
  if (!uuid.safeParse(groupId).success) throw new NotFoundError("We couldn't find that group.");
  return ctx.run(async (tx) => {
    const o = await loadOccurrence(tx, ctx, occurrenceId);
    const [g] = await tx
      .select({ id: groups.id, name: groups.name })
      .from(groups)
      .where(and(eq(groups.id, groupId), eq(groups.organizationId, ctx.orgId), isNull(groups.deletedAt)))
      .limit(1);
    if (!g) throw new NotFoundError("We couldn't find that group.");
    const members = await tx
      .select({ id: people.id })
      .from(groupMembers)
      .innerJoin(people, eq(people.id, groupMembers.personId))
      .where(and(eq(groupMembers.groupId, g.id), isNull(people.deletedAt)));
    const added = await markPresent(tx, ctx, { id: o.occurrence.id, date: o.occurrence.date, serviceName: o.serviceName }, members.map((m) => m.id));
    return { group: g.name, added: added.length, members: members.length };
  });
}

/** Groups to offer in "mark all members of a group present". */
export async function rollCallGroups(ctx: Ctx) {
  ctx.require("attendance.record");
  return ctx.run((tx) =>
    tx
      .select({
        id: groups.id,
        name: groups.name,
        members: sql<number>`(select count(*)::int from ${groupMembers} where ${q(groupMembers.groupId)} = ${q(groups.id)})`,
      })
      .from(groups)
      .where(and(eq(groups.organizationId, ctx.orgId), isNull(groups.deletedAt), eq(groups.isActive, true)))
      .orderBy(asc(groups.name)),
  );
}

const count = (label: string) => z.coerce.number({ error: `${label} must be a number` }).int(`${label} must be a whole number`).min(0, `${label} can't be negative`).max(100000);
export const headcountInput = z
  .object({
    men: count("Men"),
    women: count("Women"),
    children: count("Children"),
    firstTimers: count("First-timers"),
    notes: z
      .string()
      .trim()
      .max(2000)
      .transform((v) => v || null)
      .nullish(),
  })
  .refine((v) => v.men + v.women + v.children === 0 || v.firstTimers <= v.men + v.women + v.children, {
    path: ["firstTimers"],
    message: "First-timers are part of the headcount, so they can't be more than the total.",
  });

export async function saveHeadcount(ctx: Ctx, occurrenceId: string, raw: z.input<typeof headcountInput>) {
  ctx.require("attendance.record");
  const input = headcountInput.parse(raw);
  return ctx.run(async (tx) => {
    const o = await loadOccurrence(tx, ctx, occurrenceId);
    await tx
      .update(serviceOccurrences)
      .set({ ...input, recordedById: ctx.userId })
      .where(and(eq(serviceOccurrences.id, o.occurrence.id), eq(serviceOccurrences.organizationId, ctx.orgId)));
    return input.men + input.women + input.children;
  });
}

/* ─────────────────────────── Absence ─────────────────────────── */

/**
 * Regulars who were at roll-call on at least `threshold` of the earlier
 * Sundays in the last quarter but missed each of the last `threshold` Sundays
 * that had a roll-call. Only fires once a church actually takes roll-call.
 */
export async function sundayAbsentees(ctx: Ctx, tx?: Tx, limit = 200) {
  requireView(ctx);
  const exec = async (t: Tx) => {
    const [settings] = await t
      .select({ weeks: organizationSettings.absenceThresholdWeeks })
      .from(organizationSettings)
      .where(eq(organizationSettings.organizationId, ctx.orgId));
    const threshold = Math.max(1, settings?.weeks ?? 3);
    const dates = (
      await t.execute<{ date: string }>(sql`
        select distinct to_char(o.date, 'YYYY-MM-DD') as date from service_occurrences o
        where o.organization_id = ${ctx.orgId} and o.date > current_date - 91 and o.date <= current_date
          and exists (select 1 from attendance a where a.occurrence_id = o.id)
        order by 1 desc`)
    ).map((r) => r.date);
    const recent = dates.slice(0, threshold);
    const earlier = dates.slice(threshold);
    if (recent.length < threshold || earlier.length < threshold) return { threshold, people: [] as AbsentPerson[], recent };
    const list = (ds: string[]) => sql.join(ds.map((d) => sql`${d}::date`), sql`, `);
    const rows = await t.execute<{ id: string; first_name: string; last_name: string; phone: string | null; status: string; last_seen: string | null }>(sql`
      select p.id, p.first_name, p.last_name, p.phone, p.status,
             (select to_char(max(a.date), 'YYYY-MM-DD') from attendance a where a.person_id = p.id) as last_seen
      from people p
      where p.organization_id = ${ctx.orgId} and p.deleted_at is null and p.status in ('member', 'regular')
        and (select count(distinct a.date) from attendance a
             where a.person_id = p.id and a.occurrence_id is not null and a.date in (${list(earlier)})) >= ${threshold}
        and not exists (select 1 from attendance a
             where a.person_id = p.id and a.kind = 'service' and a.date in (${list(recent)}))
      order by last_seen desc nulls last, p.first_name
      limit ${limit}`);
    return {
      threshold,
      recent,
      people: rows.map((r) => ({ id: r.id, firstName: r.first_name, lastName: r.last_name, phone: r.phone, status: r.status, lastSeen: r.last_seen })),
    };
  };
  return tx ? exec(tx) : ctx.run(exec);
}
export type AbsentPerson = { id: string; firstName: string; lastName: string; phone: string | null; status: string; lastSeen: string | null };

/** Service attendance for one person (profile). */
export async function personServiceAttendance(ctx: Ctx, personId: string) {
  requireView(ctx);
  return ctx.run(async (tx) => {
    const rows = await tx
      .select({ date: attendance.date, serviceName: services.name })
      .from(attendance)
      .leftJoin(serviceOccurrences, eq(serviceOccurrences.id, attendance.occurrenceId))
      .leftJoin(services, eq(services.id, serviceOccurrences.serviceId))
      .where(and(eq(attendance.organizationId, ctx.orgId), eq(attendance.personId, personId), eq(attendance.kind, "service"), sql`${attendance.date} > current_date - 91`))
      .orderBy(desc(attendance.date));
    return rows;
  });
}
