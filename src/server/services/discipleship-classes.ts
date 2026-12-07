import "server-only";
import { and, asc, count, desc, eq, gt, gte, inArray, isNotNull, isNull, lt, lte, sql } from "drizzle-orm";
import { z } from "zod";
import { addDays, formatInZone, todayIn } from "@/lib/dates";
import type { Ctx } from "@/server/authz/context";
import type { Tx } from "@/server/db";
import { attendance, discipleshipParticipants, discipleshipPathways, discipleshipProgress, discipleshipSessions, discipleshipSteps, people, users } from "@/server/db/schema";
import { NotFoundError, ValidationError } from "@/server/errors";
import { audit } from "./audit";
import { churchCalendar } from "./calendar";
import { toggleStep } from "./discipleship";
import { notify } from "./notifications";
import { assertTeamMember } from "./people";

/**
 * Discipleship classes (sessions): scheduling, editing, attendance (stored as
 * `class` attendance, so it counts as being seen) and the day-before reminder
 * for the class leader and the mentors walking with its participants.
 */

const uuid = z.uuid();

export const sessionInput = z.object({
  title: z.string().trim().min(1, "Give the class a title").max(120),
  startsAt: z.date({ error: "Choose a valid date and time" }).refine((d) => !Number.isNaN(d.getTime()), "Choose a valid date and time"),
  location: z.string().trim().max(120).nullish().transform((v) => v || null),
  leaderId: z.uuid().nullish().or(z.literal("").transform(() => null)),
  stepId: z.uuid().nullish().or(z.literal("").transform(() => null)),
});

async function loadSession(tx: Tx, orgId: string, id: string) {
  if (!uuid.safeParse(id).success) throw new NotFoundError("We couldn't find that class.");
  const [s] = await tx
    .select({ session: discipleshipSessions, pathwayName: discipleshipPathways.name })
    .from(discipleshipSessions)
    .innerJoin(discipleshipPathways, eq(discipleshipPathways.id, discipleshipSessions.pathwayId))
    .where(and(eq(discipleshipSessions.id, id), eq(discipleshipSessions.organizationId, orgId)));
  if (!s) throw new NotFoundError("We couldn't find that class.");
  return s;
}

async function checkStep(tx: Tx, pathwayId: string, stepId: string | null | undefined) {
  if (!stepId) return;
  const [st] = await tx
    .select({ id: discipleshipSteps.id })
    .from(discipleshipSteps)
    .where(and(eq(discipleshipSteps.id, stepId), eq(discipleshipSteps.pathwayId, pathwayId), isNull(discipleshipSteps.archivedAt)));
  if (!st) throw new ValidationError("That step isn't part of this pathway.");
}

export async function scheduleClass(ctx: Ctx, pathwayId: string, raw: z.input<typeof sessionInput>) {
  ctx.require("discipleship.manage");
  const input = sessionInput.parse(raw);
  if (!uuid.safeParse(pathwayId).success) throw new NotFoundError("We couldn't find that pathway.");
  return ctx.run(async (tx) => {
    const [p] = await tx
      .select({ id: discipleshipPathways.id })
      .from(discipleshipPathways)
      .where(and(eq(discipleshipPathways.id, pathwayId), eq(discipleshipPathways.organizationId, ctx.orgId)));
    if (!p) throw new NotFoundError("We couldn't find that pathway.");
    await assertTeamMember(tx, ctx.orgId, input.leaderId);
    await checkStep(tx, pathwayId, input.stepId);
    const [s] = await tx
      .insert(discipleshipSessions)
      .values({ organizationId: ctx.orgId, pathwayId, ...input })
      .returning({ id: discipleshipSessions.id });
    return s!.id;
  });
}

export async function updateClass(ctx: Ctx, sessionId: string, raw: z.input<typeof sessionInput>) {
  ctx.require("discipleship.manage");
  const input = sessionInput.parse(raw);
  await ctx.run(async (tx) => {
    const { session } = await loadSession(tx, ctx.orgId, sessionId);
    await assertTeamMember(tx, ctx.orgId, input.leaderId);
    await checkStep(tx, session.pathwayId, input.stepId);
    const moved = session.startsAt.getTime() !== input.startsAt.getTime();
    await tx
      .update(discipleshipSessions)
      .set({ ...input, ...(moved ? { reminderSentAt: null } : {}) })
      .where(eq(discipleshipSessions.id, session.id));
    // Attendance is dated by the class: keep it in step if the day changed.
    if (moved) {
      const cal = await churchCalendar(tx, ctx.orgId);
      await tx.update(attendance).set({ date: todayIn(cal.timezone, input.startsAt) }).where(eq(attendance.sessionId, session.id));
    }
  });
}

/** Deleting a class also removes its attendance (progress on steps stays). */
export async function deleteClass(ctx: Ctx, sessionId: string) {
  ctx.require("discipleship.manage");
  return ctx.run(async (tx) => {
    const { session, pathwayName } = await loadSession(tx, ctx.orgId, sessionId);
    await tx.delete(discipleshipSessions).where(eq(discipleshipSessions.id, session.id));
    await audit(tx, ctx, { action: "discipleship.class_deleted", summary: `Deleted the class “${session.title}” (${pathwayName})`, resourceType: "discipleship_session", resourceId: session.id });
    return session.pathwayId;
  });
}

/** A class with its roll: the pathway's participants (not withdrawn), plus anyone else marked present. */
export async function getClass(ctx: Ctx, sessionId: string) {
  ctx.require("discipleship.view");
  return ctx.run(async (tx) => {
    const { session, pathwayName } = await loadSession(tx, ctx.orgId, sessionId);
    const [leader] = session.leaderId ? await tx.select({ name: users.name }).from(users).where(eq(users.id, session.leaderId)) : [];
    const [step] = session.stepId ? await tx.select({ id: discipleshipSteps.id, title: discipleshipSteps.title }).from(discipleshipSteps).where(eq(discipleshipSteps.id, session.stepId)) : [];
    const roster = await tx
      .select({
        personId: people.id,
        participantId: discipleshipParticipants.id,
        firstName: people.firstName,
        lastName: people.lastName,
        status: discipleshipParticipants.status,
        present: sql<boolean>`exists (select 1 from ${attendance} a where a.session_id = ${session.id} and a.person_id = "people"."id")`,
        stepDone: session.stepId
          ? sql<boolean>`exists (select 1 from ${discipleshipProgress} dp where dp.participant_id = ${discipleshipParticipants.id} and dp.step_id = ${session.stepId})`
          : sql<boolean>`false`,
      })
      .from(discipleshipParticipants)
      .innerJoin(people, eq(people.id, discipleshipParticipants.personId))
      .where(
        and(
          eq(discipleshipParticipants.pathwayId, session.pathwayId),
          eq(discipleshipParticipants.organizationId, ctx.orgId),
          isNull(people.deletedAt),
          sql`(${discipleshipParticipants.status} <> 'withdrawn' or exists (select 1 from ${attendance} a where a.session_id = ${session.id} and a.person_id = "people"."id"))`,
        ),
      )
      .orderBy(asc(people.firstName), asc(people.lastName));
    return { session, pathwayName, leaderName: leader?.name ?? null, step: step ?? null, roster };
  });
}

/** Tap-to-mark. Only people on the pathway can be marked at its classes. */
export async function setClassPresence(ctx: Ctx, sessionId: string, personId: string, present: boolean) {
  ctx.require("discipleship.create");
  if (!uuid.safeParse(personId).success) throw new NotFoundError("We couldn't find that person.");
  return ctx.run(async (tx) => {
    const { session } = await loadSession(tx, ctx.orgId, sessionId);
    const [part] = await tx
      .select({ id: discipleshipParticipants.id })
      .from(discipleshipParticipants)
      .where(and(eq(discipleshipParticipants.pathwayId, session.pathwayId), eq(discipleshipParticipants.personId, personId)));
    if (!part) throw new ValidationError("Only people on this pathway can be marked at its classes.");
    if (present) {
      const cal = await churchCalendar(tx, ctx.orgId);
      await tx
        .insert(attendance)
        .values({ organizationId: ctx.orgId, personId, kind: "class", date: todayIn(cal.timezone, session.startsAt), sessionId: session.id, recordedById: ctx.userId })
        .onConflictDoNothing();
    } else {
      await tx.delete(attendance).where(and(eq(attendance.sessionId, session.id), eq(attendance.personId, personId)));
    }
    const [n] = await tx.select({ n: count() }).from(attendance).where(eq(attendance.sessionId, session.id));
    return n?.n ?? 0;
  });
}

/** For a class that covers a step: records that step for everyone marked present. */
export async function completeStepForPresent(ctx: Ctx, sessionId: string) {
  ctx.require("discipleship.create");
  const { session, roster, step } = await getClass(ctx, sessionId);
  if (!session.stepId || !step) throw new ValidationError("This class isn't linked to a step. Edit the class to choose one.");
  const todo = roster.filter((r) => r.present && !r.stepDone && r.status !== "withdrawn");
  for (const r of todo) await toggleStep(ctx, r.participantId, session.stepId, true);
  return { done: todo.length, step: step.title };
}

/** Upcoming and recent classes for a pathway, with how many came. */
export async function pathwayClasses(ctx: Ctx, pathwayId: string) {
  ctx.require("discipleship.view");
  return ctx.run(async (tx) => {
    const base = {
      id: discipleshipSessions.id,
      title: discipleshipSessions.title,
      startsAt: discipleshipSessions.startsAt,
      location: discipleshipSessions.location,
      leaderName: users.name,
      stepTitle: discipleshipSteps.title,
      present: sql<number>`(select count(*)::int from ${attendance} a where a.session_id = ${discipleshipSessions.id})`,
    };
    const q = () =>
      tx
        .select(base)
        .from(discipleshipSessions)
        .leftJoin(users, eq(users.id, discipleshipSessions.leaderId))
        .leftJoin(discipleshipSteps, eq(discipleshipSteps.id, discipleshipSessions.stepId));
    const cutoff = new Date(Date.now() - 6 * 3600_000); // A class this evening still counts as "upcoming" until well after it ends.
    const mine = and(eq(discipleshipSessions.pathwayId, pathwayId), eq(discipleshipSessions.organizationId, ctx.orgId));
    const upcoming = await q().where(and(mine, gt(discipleshipSessions.startsAt, cutoff))).orderBy(asc(discipleshipSessions.startsAt)).limit(10);
    const past = await q().where(and(mine, lte(discipleshipSessions.startsAt, cutoff))).orderBy(desc(discipleshipSessions.startsAt)).limit(10);
    return { upcoming, past };
  });
}

/**
 * The day-before reminder: for each class starting in the next 24 hours, the
 * leader and the mentors of its active participants hear about it once.
 */
export async function sendClassReminders(ctx: Ctx) {
  return ctx.run(async (tx) => {
    const now = new Date();
    const due = await tx
      .select({ s: discipleshipSessions, pathwayName: discipleshipPathways.name })
      .from(discipleshipSessions)
      .innerJoin(discipleshipPathways, eq(discipleshipPathways.id, discipleshipSessions.pathwayId))
      .where(
        and(
          eq(discipleshipSessions.organizationId, ctx.orgId),
          isNull(discipleshipSessions.reminderSentAt),
          gte(discipleshipSessions.startsAt, now),
          lt(discipleshipSessions.startsAt, new Date(now.getTime() + 24 * 3600_000)),
        ),
      )
      .limit(100);
    if (!due.length) return 0;
    const cal = await churchCalendar(tx, ctx.orgId);
    let sent = 0;
    for (const { s, pathwayName } of due) {
      const mentors = await tx
        .selectDistinct({ id: discipleshipParticipants.mentorId })
        .from(discipleshipParticipants)
        .where(and(eq(discipleshipParticipants.pathwayId, s.pathwayId), eq(discipleshipParticipants.status, "active"), isNotNull(discipleshipParticipants.mentorId)));
      const recipients = [...new Set([s.leaderId, ...mentors.map((m) => m.id)].filter((x): x is string => !!x))];
      const day = todayIn(cal.timezone, s.startsAt);
      const when = `${day === cal.today ? "today" : day === addDays(cal.today, 1) ? "tomorrow" : formatInZone(s.startsAt, cal.timezone, { weekday: "long" })} at ${formatInZone(s.startsAt, cal.timezone, { hour: "numeric", minute: "2-digit" })}`;
      const valid = recipients.length ? await tx.select({ id: users.id }).from(users).where(inArray(users.id, recipients)) : [];
      for (const r of valid) {
        await notify(tx, ctx.orgId, {
          userId: r.id,
          type: "discipleship.reminder",
          title: `${s.title} is ${when}`,
          body: `${pathwayName}${s.location ? ` · ${s.location}` : ""}`,
          href: `/discipleship/${s.pathwayId}/classes/${s.id}`,
        });
        sent++;
      }
      await tx.update(discipleshipSessions).set({ reminderSentAt: now }).where(eq(discipleshipSessions.id, s.id));
    }
    return sent;
  });
}
