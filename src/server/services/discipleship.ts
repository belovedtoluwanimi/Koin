import "server-only";
import { and, asc, count, desc, eq, gt, isNull, lt, or, sql } from "drizzle-orm";
import { z } from "zod";
import type { Ctx } from "@/server/authz/context";
import { q } from "@/server/db/sql";
import type { Tx } from "@/server/db";
import {
  discipleshipParticipants,
  discipleshipPathways,
  discipleshipProgress,
  discipleshipSessions,
  discipleshipSteps,
  organizationSettings,
  people,
  users,
} from "@/server/db/schema";
import { NotFoundError, ValidationError } from "@/server/errors";
import { fireTrigger } from "./automation-engine";
import { recordActivity } from "./activity";
import { assertTeamMember, findPersonOrThrow } from "./people";

/*
 * Progress is an organisational tool for walking alongside people.
 * It is never presented as a measure of anyone's relationship with God.
 */

const idOk = (id: string) => z.uuid().safeParse(id).success;

async function loadPathway(tx: Tx, orgId: string, id: string) {
  if (!idOk(id)) throw new NotFoundError("We couldn't find that pathway.");
  const [p] = await tx
    .select()
    .from(discipleshipPathways)
    .where(and(eq(discipleshipPathways.id, id), eq(discipleshipPathways.organizationId, orgId)))
    .limit(1);
  if (!p) throw new NotFoundError("We couldn't find that pathway.");
  return p;
}

const stepCount = sql<number>`(select count(*)::int from ${discipleshipSteps} where ${q(discipleshipSteps.pathwayId)} = ${q(discipleshipPathways.id)} and ${q(discipleshipSteps.archivedAt)} is null)`;

export async function listPathways(ctx: Ctx) {
  ctx.require("discipleship.view");
  return ctx.run((tx) =>
    tx
      .select({
        id: discipleshipPathways.id,
        name: discipleshipPathways.name,
        description: discipleshipPathways.description,
        isActive: discipleshipPathways.isActive,
        steps: stepCount,
        active: sql<number>`(select count(*)::int from ${discipleshipParticipants} dp where dp.pathway_id = ${q(discipleshipPathways.id)} and dp.status = 'active')`,
        completed: sql<number>`(select count(*)::int from ${discipleshipParticipants} dp where dp.pathway_id = ${q(discipleshipPathways.id)} and dp.status = 'completed')`,
      })
      .from(discipleshipPathways)
      .where(eq(discipleshipPathways.organizationId, ctx.orgId))
      .orderBy(desc(discipleshipPathways.isActive), asc(discipleshipPathways.name)),
  );
}

async function stallDays(tx: Tx, orgId: string) {
  const [s] = await tx
    .select({ d: organizationSettings.discipleshipStallDays })
    .from(organizationSettings)
    .where(eq(organizationSettings.organizationId, orgId));
  return s?.d ?? 21;
}

export async function getPathway(ctx: Ctx, id: string) {
  ctx.require("discipleship.view");
  return ctx.run(async (tx) => {
    const pathway = await loadPathway(tx, ctx.orgId, id);
    const steps = await tx
      .select()
      .from(discipleshipSteps)
      .where(and(eq(discipleshipSteps.pathwayId, id), eq(discipleshipSteps.organizationId, ctx.orgId), isNull(discipleshipSteps.archivedAt)))
      .orderBy(asc(discipleshipSteps.position));
    const days = await stallDays(tx, ctx.orgId);
    const participants = await tx
      .select({
        id: discipleshipParticipants.id,
        status: discipleshipParticipants.status,
        startedAt: discipleshipParticipants.startedAt,
        lastProgressAt: discipleshipParticipants.lastProgressAt,
        completedAt: discipleshipParticipants.completedAt,
        personId: people.id,
        firstName: people.firstName,
        lastName: people.lastName,
        mentorId: discipleshipParticipants.mentorId,
        mentorName: users.name,
        completedSteps: sql<string[]>`coalesce((select array_agg(dp.step_id) from ${discipleshipProgress} dp join ${discipleshipSteps} ds on ds.id = dp.step_id where dp.participant_id = ${q(discipleshipParticipants.id)} and ds.archived_at is null), '{}')`,
        fallingBehind: sql<boolean>`(${discipleshipParticipants.status} = 'active' and coalesce(${discipleshipParticipants.lastProgressAt}, ${discipleshipParticipants.startedAt}) < now() - make_interval(days => ${days}))`,
      })
      .from(discipleshipParticipants)
      .innerJoin(people, eq(people.id, discipleshipParticipants.personId))
      .leftJoin(users, eq(users.id, discipleshipParticipants.mentorId))
      .where(and(eq(discipleshipParticipants.pathwayId, id), eq(discipleshipParticipants.organizationId, ctx.orgId), isNull(people.deletedAt)))
      .orderBy(asc(discipleshipParticipants.status), asc(people.firstName));
    const sessions = await tx
      .select({
        id: discipleshipSessions.id,
        title: discipleshipSessions.title,
        startsAt: discipleshipSessions.startsAt,
        location: discipleshipSessions.location,
        leaderName: users.name,
      })
      .from(discipleshipSessions)
      .leftJoin(users, eq(users.id, discipleshipSessions.leaderId))
      .where(and(eq(discipleshipSessions.pathwayId, id), gt(discipleshipSessions.startsAt, new Date(Date.now() - 86400_000))))
      .orderBy(asc(discipleshipSessions.startsAt))
      .limit(10);
    return { pathway, steps, participants, sessions, stallDays: days };
  });
}

const pathwayInput = z.object({
  name: z.string().trim().min(2, "Name the pathway").max(80),
  description: z.string().trim().max(500).nullish(),
  steps: z.array(z.object({ id: z.uuid().optional(), title: z.string().trim().min(1).max(120), description: z.string().trim().max(1000).nullish(), resourceUrl: z.url().nullish().or(z.literal("").transform(() => null)) })).min(1, "Add at least one step").max(52),
});

export async function savePathway(ctx: Ctx, id: string | null, raw: z.input<typeof pathwayInput>) {
  ctx.require("discipleship.manage");
  const input = pathwayInput.parse(raw);
  return ctx.run(async (tx) => {
    let pathwayId = id;
    if (pathwayId) {
      await loadPathway(tx, ctx.orgId, pathwayId);
      await tx
        .update(discipleshipPathways)
        .set({ name: input.name, description: input.description })
        .where(eq(discipleshipPathways.id, pathwayId));
    } else {
      const [p] = await tx
        .insert(discipleshipPathways)
        .values({ organizationId: ctx.orgId, name: input.name, description: input.description })
        .returning({ id: discipleshipPathways.id });
      pathwayId = p!.id;
    }
    const existing = await tx
      .select({ id: discipleshipSteps.id })
      .from(discipleshipSteps)
      .where(and(eq(discipleshipSteps.pathwayId, pathwayId), isNull(discipleshipSteps.archivedAt)));
    const keep = new Set(input.steps.map((s) => s.id).filter(Boolean));
    for (const [i, s] of input.steps.entries()) {
      if (s.id && existing.some((e) => e.id === s.id)) {
        await tx
          .update(discipleshipSteps)
          .set({ title: s.title, description: s.description, resourceUrl: s.resourceUrl, position: i })
          .where(and(eq(discipleshipSteps.id, s.id), eq(discipleshipSteps.pathwayId, pathwayId)));
      } else {
        await tx.insert(discipleshipSteps).values({
          organizationId: ctx.orgId,
          pathwayId,
          position: i,
          title: s.title,
          description: s.description,
          resourceUrl: s.resourceUrl,
        });
      }
    }
    // A removed step is archived, not deleted: who completed it stays on record. Progress counts only current steps.
    for (const e of existing.filter((e) => !keep.has(e.id))) {
      await tx.update(discipleshipSteps).set({ archivedAt: new Date() }).where(and(eq(discipleshipSteps.id, e.id), eq(discipleshipSteps.pathwayId, pathwayId)));
    }
    return pathwayId;
  });
}

export async function enrolParticipant(ctx: Ctx, pathwayId: string, personId: string, mentorId?: string | null) {
  ctx.require("discipleship.create");
  return ctx.run(async (tx) => {
    const pathway = await loadPathway(tx, ctx.orgId, pathwayId);
    const person = await findPersonOrThrow(tx, ctx.orgId, personId);
    await assertTeamMember(tx, ctx.orgId, mentorId);
    const [existing] = await tx
      .select({ id: discipleshipParticipants.id })
      .from(discipleshipParticipants)
      .where(and(eq(discipleshipParticipants.pathwayId, pathway.id), eq(discipleshipParticipants.personId, person.id)));
    if (existing) throw new ValidationError(`${person.firstName} is already on ${pathway.name}.`);
    const [p] = await tx
      .insert(discipleshipParticipants)
      .values({ organizationId: ctx.orgId, pathwayId: pathway.id, personId: person.id, mentorId: mentorId || null })
      .returning();
    await recordActivity(tx, ctx, {
      personId: person.id,
      type: "discipleship.started",
      summary: `Started ${pathway.name}`,
      permission: "discipleship.view",
      resourceType: "pathway",
      resourceId: pathway.id,
    });
    return p!;
  });
}

async function loadParticipant(tx: Tx, orgId: string, id: string) {
  if (!idOk(id)) throw new NotFoundError("We couldn't find that participant.");
  const [p] = await tx
    .select()
    .from(discipleshipParticipants)
    .where(and(eq(discipleshipParticipants.id, id), eq(discipleshipParticipants.organizationId, orgId)))
    .limit(1);
  if (!p) throw new NotFoundError("We couldn't find that participant.");
  return p;
}

/** Toggles a step for a participant; completes the pathway when every step is done. */
export async function toggleStep(ctx: Ctx, participantId: string, stepId: string, done: boolean) {
  ctx.require("discipleship.create");
  return ctx.run(async (tx) => {
    const part = await loadParticipant(tx, ctx.orgId, participantId);
    if (!idOk(stepId)) throw new NotFoundError("We couldn't find that step.");
    const [step] = await tx
      .select()
      .from(discipleshipSteps)
      .where(and(eq(discipleshipSteps.id, stepId), eq(discipleshipSteps.pathwayId, part.pathwayId), isNull(discipleshipSteps.archivedAt)));
    if (!step) throw new NotFoundError("We couldn't find that step. It may have been removed from the pathway.");
    if (done) {
      const added = await tx
        .insert(discipleshipProgress)
        .values({ organizationId: ctx.orgId, participantId: part.id, stepId: step.id, recordedById: ctx.userId })
        .onConflictDoNothing()
        .returning({ stepId: discipleshipProgress.stepId });
      if (added.length) await fireTrigger(ctx, tx, "discipleship_step_completed", { personId: part.personId }, `step:${part.id}:${step.id}`);
    } else {
      await tx
        .delete(discipleshipProgress)
        .where(and(eq(discipleshipProgress.participantId, part.id), eq(discipleshipProgress.stepId, step.id)));
    }
    const [{ total }] = (await tx
      .select({ total: count() })
      .from(discipleshipSteps)
      .where(and(eq(discipleshipSteps.pathwayId, part.pathwayId), isNull(discipleshipSteps.archivedAt)))) as [{ total: number }];
    const [{ completed }] = (await tx
      .select({ completed: count() })
      .from(discipleshipProgress)
      .innerJoin(discipleshipSteps, eq(discipleshipSteps.id, discipleshipProgress.stepId))
      .where(and(eq(discipleshipProgress.participantId, part.id), isNull(discipleshipSteps.archivedAt)))) as [{ completed: number }];
    const finished = total > 0 && completed >= total;
    await tx
      .update(discipleshipParticipants)
      .set({
        lastProgressAt: new Date(),
        status: finished ? "completed" : part.status === "completed" ? "active" : part.status,
        completedAt: finished ? (part.completedAt ?? new Date()) : null,
      })
      .where(eq(discipleshipParticipants.id, part.id));
    if (finished && part.status !== "completed") {
      const [pw] = await tx.select({ name: discipleshipPathways.name }).from(discipleshipPathways).where(eq(discipleshipPathways.id, part.pathwayId));
      await recordActivity(tx, ctx, {
        personId: part.personId,
        type: "discipleship.completed",
        summary: `Completed ${pw?.name ?? "a pathway"}`,
        permission: "discipleship.view",
        resourceType: "pathway",
        resourceId: part.pathwayId,
      });
    } else if (done) {
      await recordActivity(tx, ctx, {
        personId: part.personId,
        type: "discipleship.step",
        summary: `Completed ${step.title}`,
        permission: "discipleship.view",
        resourceType: "pathway",
        resourceId: part.pathwayId,
      });
    }
    return { completed, total, finished };
  });
}

export async function updateParticipant(ctx: Ctx, participantId: string, input: { status?: "active" | "paused" | "withdrawn"; mentorId?: string | null }) {
  ctx.require("discipleship.create");
  await ctx.run(async (tx) => {
    const part = await loadParticipant(tx, ctx.orgId, participantId);
    if (input.mentorId !== undefined) await assertTeamMember(tx, ctx.orgId, input.mentorId);
    await tx.update(discipleshipParticipants).set(input).where(eq(discipleshipParticipants.id, part.id));
  });
}

export async function scheduleSession(ctx: Ctx, pathwayId: string, input: { title: string; startsAt: Date; location?: string | null; leaderId?: string | null }) {
  ctx.require("discipleship.manage");
  if (!input.title.trim()) throw new ValidationError("Give the class a title.");
  if (Number.isNaN(input.startsAt.getTime())) throw new ValidationError("Choose a valid date and time.");
  await ctx.run(async (tx) => {
    await loadPathway(tx, ctx.orgId, pathwayId);
    await assertTeamMember(tx, ctx.orgId, input.leaderId);
    await tx.insert(discipleshipSessions).values({
      organizationId: ctx.orgId,
      pathwayId,
      title: input.title.trim().slice(0, 120),
      startsAt: input.startsAt,
      location: input.location?.trim().slice(0, 120) || null,
      leaderId: input.leaderId || null,
    });
  });
}

export async function discipleshipOverview(ctx: Ctx) {
  ctx.require("discipleship.view");
  return ctx.run(async (tx) => {
    const days = await stallDays(tx, ctx.orgId);
    const behindCond = and(
      eq(discipleshipParticipants.organizationId, ctx.orgId),
      eq(discipleshipParticipants.status, "active"),
      lt(sql`coalesce(${discipleshipParticipants.lastProgressAt}, ${discipleshipParticipants.startedAt})`, sql`now() - make_interval(days => ${days})`),
    );
    const [active] = await tx
      .select({ n: count() })
      .from(discipleshipParticipants)
      .where(and(eq(discipleshipParticipants.organizationId, ctx.orgId), eq(discipleshipParticipants.status, "active")));
    const [completed] = await tx
      .select({ n: count() })
      .from(discipleshipParticipants)
      .where(and(eq(discipleshipParticipants.organizationId, ctx.orgId), eq(discipleshipParticipants.status, "completed")));
    const behind = await tx
      .select({
        id: discipleshipParticipants.id,
        personId: people.id,
        firstName: people.firstName,
        lastName: people.lastName,
        pathwayId: discipleshipPathways.id,
        pathway: discipleshipPathways.name,
        since: sql<Date>`coalesce(${discipleshipParticipants.lastProgressAt}, ${discipleshipParticipants.startedAt})`,
      })
      .from(discipleshipParticipants)
      .innerJoin(people, eq(people.id, discipleshipParticipants.personId))
      .innerJoin(discipleshipPathways, eq(discipleshipPathways.id, discipleshipParticipants.pathwayId))
      .where(and(behindCond, isNull(people.deletedAt)))
      .orderBy(asc(sql`coalesce(${discipleshipParticipants.lastProgressAt}, ${discipleshipParticipants.startedAt})`))
      .limit(20);
    const [behindCount] = await tx.select({ n: count() }).from(discipleshipParticipants).where(behindCond);
    const upcoming = await tx
      .select({
        id: discipleshipSessions.id,
        title: discipleshipSessions.title,
        startsAt: discipleshipSessions.startsAt,
        location: discipleshipSessions.location,
        pathwayId: discipleshipPathways.id,
        pathway: discipleshipPathways.name,
        leaderName: users.name,
      })
      .from(discipleshipSessions)
      .innerJoin(discipleshipPathways, eq(discipleshipPathways.id, discipleshipSessions.pathwayId))
      .leftJoin(users, eq(users.id, discipleshipSessions.leaderId))
      .where(and(eq(discipleshipSessions.organizationId, ctx.orgId), gt(discipleshipSessions.startsAt, new Date())))
      .orderBy(asc(discipleshipSessions.startsAt))
      .limit(6);
    const mentors = await tx
      .select({ id: users.id, name: users.name, n: count() })
      .from(discipleshipParticipants)
      .innerJoin(users, eq(users.id, discipleshipParticipants.mentorId))
      .where(and(eq(discipleshipParticipants.organizationId, ctx.orgId), eq(discipleshipParticipants.status, "active")))
      .groupBy(users.id, users.name)
      .orderBy(desc(count()))
      .limit(8);
    return {
      active: active?.n ?? 0,
      completed: completed?.n ?? 0,
      behindCount: behindCount?.n ?? 0,
      behind,
      upcoming,
      mentors,
      stallDays: days,
    };
  });
}

/** Optional search scope used by global search. */
export function pathwaySearch(q: string) {
  return or(sql`lower(${discipleshipPathways.name}) like ${`%${q.toLowerCase()}%`}`);
}
