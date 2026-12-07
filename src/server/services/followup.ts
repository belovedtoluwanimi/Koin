import "server-only";
import { and, asc, count, desc, eq, gt, inArray, isNotNull, isNull, lt, or, sql } from "drizzle-orm";
import { z } from "zod";
import type { Ctx } from "@/server/authz/context";
import { q } from "@/server/db/sql";
import type { Tx } from "@/server/db";
import {
  automations,
  followUpStages,
  followUpTasks,
  followUps,
  organizationMemberships,
  organizationSettings,
  people,
  rolePermissions,
  roles,
  users,
  type AutomationStep,
} from "@/server/db/schema";
import { ForbiddenError, NotFoundError, ValidationError } from "@/server/errors";
import { STAGE_MILESTONES, TASK_OUTCOMES, outcomeOf, type StageMilestone } from "@/lib/constants";
import { addDays, zonedToUtc } from "@/lib/dates";
import { recordActivity } from "./activity";
import { enqueueJob } from "./jobs";
import { sendTemplateByKey } from "./messaging";
import { notify } from "./notifications";
import { churchCalendar } from "./calendar";
import { assertTeamMember, createPerson, displayName, findPersonOrThrow, personInput, phoneSchema, type PersonInput } from "./people";

const uuid = z.uuid();
const ensureId = (id: string, what = "that") => {
  if (!uuid.safeParse(id).success) throw new NotFoundError(`We couldn't find ${what}.`);
};

/* ─────────────────────────── Stages ─────────────────────────── */

export async function listStages(ctx: Ctx, tx?: Tx) {
  const q = (t: Tx) =>
    t.select().from(followUpStages).where(eq(followUpStages.organizationId, ctx.orgId)).orderBy(asc(followUpStages.position));
  return tx ? q(tx) : ctx.run(q);
}

/** Where each milestone sits in this church's journey (stage position), or null if no stage is marked with it. */
export async function stageMilestones(tx: Tx, orgId: string): Promise<Record<StageMilestone, number | null>> {
  const rows = await tx
    .select({ milestone: followUpStages.milestone, position: followUpStages.position })
    .from(followUpStages)
    .where(and(eq(followUpStages.organizationId, orgId), isNotNull(followUpStages.milestone)));
  const out: Record<StageMilestone, number | null> = { contacted: null, returned: null, connected: null };
  for (const r of rows) out[r.milestone!] = r.position;
  return out;
}

/**
 * The milestone the stage editor chose for stage `i` (the last stage's choice
 * is disabled, so the form sends one value fewer). `undefined` when the form
 * had no milestone choices at all: the stages keep theirs.
 */
export function milestoneFrom(values: string[], i: number, total: number): StageMilestone | null | undefined {
  if (values.length < total - 1) return undefined;
  const v = values[i] ?? "";
  return (STAGE_MILESTONES as readonly string[]).includes(v) ? (v as StageMilestone) : null;
}

async function reachesMilestone(tx: Tx, orgId: string, position: number, milestone: StageMilestone) {
  const at = (await stageMilestones(tx, orgId))[milestone];
  return at !== null && position >= at;
}

/**
 * Saves the journey. `milestone` says what reaching a stage means (for reports
 * and attention); each milestone can mark one stage. Leaving `milestone` out
 * keeps a stage's current one.
 */
export async function saveStages(ctx: Ctx, stages: { id?: string; name: string; milestone?: StageMilestone | null }[]) {
  ctx.require("organization.manage");
  const clean = stages.map((s) => ({ ...s, name: s.name.trim().slice(0, 60) })).filter((s) => s.name);
  if (clean.length < 2) throw new ValidationError("A journey needs at least two stages.");
  const chosen = clean.map((s) => s.milestone).filter(Boolean);
  if (new Set(chosen).size !== chosen.length) throw new ValidationError("Each milestone (first contact, came back, connected) can only mark one stage.");
  if (clean.at(-1)?.milestone) throw new ValidationError("The last stage completes the journey, so it can't also be a milestone. Choose an earlier stage.");
  await ctx.run(async (tx) => {
    const existing = await listStages(ctx, tx);
    const keep = new Set(clean.map((s) => s.id).filter(Boolean));
    // Clear first, so moving a milestone between stages doesn't trip the one-per-church rule.
    if (clean.some((s) => s.milestone !== undefined)) {
      await tx.update(followUpStages).set({ milestone: null }).where(eq(followUpStages.organizationId, ctx.orgId));
    }
    for (const [i, s] of clean.entries()) {
      const isFinal = i === clean.length - 1;
      const prior = existing.find((e) => e.id === s.id);
      const milestone = s.milestone === undefined ? (prior?.milestone ?? null) : s.milestone;
      if (prior) {
        await tx
          .update(followUpStages)
          .set({ name: s.name, position: i, isFinal, milestone: isFinal ? null : milestone })
          .where(and(eq(followUpStages.id, prior.id), eq(followUpStages.organizationId, ctx.orgId)));
      } else {
        await tx.insert(followUpStages).values({ organizationId: ctx.orgId, name: s.name, position: i, isFinal, milestone: isFinal ? null : milestone });
      }
    }
    for (const e of existing.filter((e) => !keep.has(e.id))) {
      const [inUse] = await tx.select({ n: count() }).from(followUps).where(eq(followUps.stageId, e.id));
      if ((inUse?.n ?? 0) > 0) throw new ValidationError(`"${e.name}" still has people in it. Move them before removing the stage.`);
      await tx.delete(followUpStages).where(and(eq(followUpStages.id, e.id), eq(followUpStages.organizationId, ctx.orgId)));
    }
  });
}

/* ─────────────────────────── Visitors ─────────────────────────── */

export const visitorInput = z.object({
  firstName: z.string().trim().min(1, "First name is required").max(80),
  lastName: z.string().trim().max(80).default(""),
  email: personInput.shape.email,
  phone: phoneSchema.nullish(),
  visitDate: z
    .string()
    .trim()
    .refine((v) => !Number.isNaN(Date.parse(v)), "Enter a valid date")
    .optional(),
  source: z.enum(["manual", "public_form", "qr", "event", "website", "whatsapp", "import"]).default("manual"),
  howHeard: z.string().trim().max(200).nullish(),
  wantsContact: z.boolean().default(true),
  wantsGroup: z.boolean().default(false),
  whatsappOptIn: z.boolean().default(false),
  assignedToId: z.uuid().nullish(),
  notes: z.string().trim().max(2000).nullish(),
  dateOfBirth: personInput.shape.dateOfBirth,
  gender: personInput.shape.gender,
  maritalStatus: personInput.shape.maritalStatus,
  weddingAnniversary: personInput.shape.weddingAnniversary,
  address: personInput.shape.address,
  city: personInput.shape.city,
});
export type VisitorInput = z.input<typeof visitorInput>;

/**
 * Records a visitor and starts their follow-up journey, then runs the
 * church's "visitor created" automations — all in one transaction so the
 * dashboard never sees a half-created visitor.
 */
export async function createVisitor(ctx: Ctx, raw: VisitorInput, existingTx?: Tx) {
  ctx.require("followup.create");
  const input = visitorInput.parse(raw);
  const exec = async (tx: Tx) => {
    const visitDate = input.visitDate ?? (await churchCalendar(tx, ctx.orgId)).today;
    await assertTeamMember(tx, ctx.orgId, input.assignedToId);

    // Reuse an existing person with the same email/phone instead of creating a duplicate.
    const match =
      input.email || input.phone
        ? (
            await tx
              .select()
              .from(people)
              .where(
                and(
                  eq(people.organizationId, ctx.orgId),
                  isNull(people.deletedAt),
                  or(input.email ? eq(people.email, input.email) : sql`false`, input.phone ? eq(people.phone, input.phone) : sql`false`),
                ),
              )
              .limit(1)
          )[0]
        : undefined;

    const person =
      match ??
      (await createPerson(
        { ...ctx, require: () => {} },
        {
          firstName: input.firstName,
          lastName: input.lastName,
          email: input.email ?? "",
          phone: input.phone ?? "",
          status: "visitor",
          firstVisitAt: visitDate,
          whatsappOptIn: input.whatsappOptIn,
          notes: input.notes ?? "",
          tags: input.wantsGroup ? ["wants-group"] : [],
          dateOfBirth: input.dateOfBirth ?? "",
          gender: input.gender ?? "",
          maritalStatus: input.maritalStatus ?? "",
          weddingAnniversary: input.weddingAnniversary ?? "",
          address: input.address ?? "",
          city: input.city ?? "",
        },
        tx,
      ));

    // Someone we already know filled in a card again: add details we didn't have, never overwrite what the team recorded.
    if (match) {
      const fill: Partial<typeof people.$inferInsert> = {};
      if (!match.dateOfBirth && input.dateOfBirth) fill.dateOfBirth = input.dateOfBirth;
      if (!match.gender && input.gender) fill.gender = input.gender;
      if (!match.maritalStatus && input.maritalStatus) fill.maritalStatus = input.maritalStatus;
      if (!match.weddingAnniversary && input.weddingAnniversary) fill.weddingAnniversary = input.weddingAnniversary;
      if (!match.address && input.address) fill.address = input.address;
      if (!match.city && input.city) fill.city = input.city;
      // They agreed to WhatsApp on this card. A STOP reply still stands until they reply START.
      if (input.whatsappOptIn && !match.whatsappOptIn && !match.whatsappOptOutAt) fill.whatsappOptIn = true;
      if (Object.keys(fill).length) await tx.update(people).set(fill).where(eq(people.id, match.id));
    }

    const r = await startFollowUp(ctx, tx, person, { ...input, visitDate, returning: !!match });
    return { personId: person.id, ...r };
  };
  return existingTx ? exec(existingTx) : ctx.run(exec);
}

/**
 * Starts a follow-up journey for someone who visited (or notes a repeat
 * visit when one is already active), then runs the "visitor created"
 * automations. Call inside the caller's transaction.
 */
export async function startFollowUp(
  ctx: Ctx,
  tx: Tx,
  person: { id: string; firstName: string; lastName: string; preferredName?: string | null },
  opts: {
    visitDate: string;
    source?: VisitorInput["source"];
    howHeard?: string | null;
    wantsContact?: boolean;
    wantsGroup?: boolean;
    assignedToId?: string | null;
    returning?: boolean;
  },
) {
  const visitDate = opts.visitDate;
  const [active] = await tx
    .select({ id: followUps.id })
    .from(followUps)
    .where(and(eq(followUps.personId, person.id), eq(followUps.organizationId, ctx.orgId), eq(followUps.status, "active")))
    .limit(1);
  if (active) {
    await recordActivity(tx, ctx, {
      personId: person.id,
      type: "visit",
      summary: "Visited again",
      permission: "followup.view",
      resourceType: "follow_up",
      resourceId: active.id,
    });
    return { followUpId: active.id, existing: true };
  }

  const [first] = await listStages(ctx, tx);
  if (!first) throw new ValidationError("Set up your follow-up journey stages first.");
  const [fu] = await tx
    .insert(followUps)
    .values({
      organizationId: ctx.orgId,
      personId: person.id,
      stageId: first.id,
      assignedToId: opts.assignedToId ?? null,
      source: opts.source ?? "manual",
      howHeard: opts.howHeard ?? null,
      wantsContact: opts.wantsContact ?? true,
      wantsGroup: opts.wantsGroup ?? false,
      visitDate,
      createdById: ctx.userId,
    })
    .returning();
  await recordActivity(tx, ctx, {
    personId: person.id,
    type: "visit",
    summary: opts.returning ? "Visited again — follow-up started" : "First visit",
    permission: "followup.view",
    resourceType: "follow_up",
    resourceId: fu!.id,
    occurredAt: new Date(`${visitDate}T12:00:00Z`),
  });
  if (opts.assignedToId) {
    await notify(tx, ctx.orgId, {
      userId: opts.assignedToId,
      type: "followup.assigned",
      title: `${displayName(person)} is yours to follow up`,
      href: `/people/${person.id}`,
    });
  }
  await runAutomations(ctx, tx, "visitor_created", { personId: person.id, followUpId: fu!.id, wantsContact: opts.wantsContact ?? true });
  // No one left without a follow-up person: if neither the form nor an automation assigned someone,
  // give them to the follow-up team member with the fewest active journeys.
  const [now] = await tx.select({ id: followUps.assignedToId }).from(followUps).where(eq(followUps.id, fu!.id));
  let assignedTo = now?.id ?? null;
  if (!assignedTo) {
    assignedTo = await pickFollowUpWorker(tx, ctx.orgId);
    if (assignedTo) {
      await tx.update(followUps).set({ assignedToId: assignedTo }).where(eq(followUps.id, fu!.id));
      await notify(tx, ctx.orgId, {
        userId: assignedTo,
        type: "followup.assigned",
        title: `${displayName(person)} is yours to follow up`,
        body: "Assigned automatically. Your follow-up leader can reassign them.",
        href: `/people/${person.id}`,
      });
    }
  }
  if (assignedTo) await attachFollowUpPerson(tx, ctx.orgId, person.id, assignedTo);
  // Someone filled in a public form (connect card, event registration): tell the people who organise follow-up.
  // Whoever was assigned (by the form or an automation) already heard about it.
  if (ctx.userId === null) {
    const [assigned] = await tx.select({ id: followUps.assignedToId }).from(followUps).where(eq(followUps.id, fu!.id));
    const how = opts.source === "event" ? "registered for an event" : opts.returning ? "visited again" : "filled in your connect card";
    for (const userId of await followUpLeaders(tx, ctx.orgId)) {
      if (!userId || userId === assigned?.id || userId === opts.assignedToId) continue;
      await notify(tx, ctx.orgId, {
        userId,
        type: "visitor.new",
        title: `New visitor: ${displayName(person)}`,
        body: `${displayName(person)} ${how}.${assigned?.id ? "" : " No one is assigned to follow up yet."}`,
        href: `/people/${person.id}`,
      });
    }
  }
  return { followUpId: fu!.id, existing: false };
}

/**
 * Adds someone from the People tab. A visitor with no first-visit date is
 * taken to have visited today, and a visitor whose first visit was in the
 * last 30 days starts the follow-up journey, exactly as if they had been
 * added as a visitor, so they count on the overview and in reports.
 */
export async function addPerson(ctx: Ctx, raw: PersonInput) {
  ctx.require("people.create");
  return ctx.run(async (tx) => {
    const { today } = await churchCalendar(tx, ctx.orgId);
    const isVisitor = (raw.status ?? "visitor") === "visitor";
    const person = await createPerson(ctx, isVisitor && !raw.firstVisitAt ? { ...raw, firstVisitAt: today } : raw, tx);
    const recentFrom = new Date(Date.parse(today) - 30 * 86400_000).toISOString().slice(0, 10);
    const visit = person.firstVisitAt;
    if (isVisitor && visit && visit >= recentFrom && visit <= today && ctx.can("followup.create") && (await listStages(ctx, tx)).length > 0) {
      await startFollowUp(ctx, tx, person, { visitDate: visit, assignedToId: person.assignedLeaderId });
    } else if (person.status === "member" && !person.assignedLeaderId) {
      // A new member gets a follow-up person to welcome them in, just like a visitor.
      const userId = await pickFollowUpWorker(tx, ctx.orgId);
      if (userId) {
        await attachFollowUpPerson(tx, ctx.orgId, person.id, userId);
        if (userId !== ctx.userId) {
          await notify(tx, ctx.orgId, {
            userId,
            type: "followup.assigned",
            title: `Welcome ${displayName(person)}, a new member`,
            body: "You're their follow-up person. Reach out this week and help them settle in.",
            href: `/people/${person.id}`,
          });
        }
      }
    }
    return person;
  });
}

/* ─────────────────────────── Automations ─────────────────────────── */

async function membersWithRoleKey(tx: Tx, orgId: string, roleKey: string) {
  return tx
    .select({ userId: organizationMemberships.userId })
    .from(organizationMemberships)
    .innerJoin(roles, eq(roles.id, organizationMemberships.roleId))
    .where(
      and(
        eq(organizationMemberships.organizationId, orgId),
        eq(organizationMemberships.status, "active"),
        eq(roles.systemKey, roleKey),
      ),
    )
    .orderBy(asc(organizationMemberships.joinedAt));
}

/**
 * The follow-up person to give a new visitor or new member to: Follow-Up Team members first,
 * then Follow-Up Leaders, then anyone who can assign follow-up, choosing whoever has the
 * fewest active journeys (longest-serving first on a tie).
 */
export async function pickFollowUpWorker(tx: Tx, orgId: string): Promise<string | null> {
  // Load = people they're walking with now: active journeys, plus anyone given to them in the last 60 days (e.g. new members).
  const load = async (userId: string) => {
    const [r] = await tx.execute<{ n: number }>(sql`
      select count(*)::int as n from (
        select person_id from ${followUps} where organization_id = ${orgId} and status = 'active' and assigned_to_id = ${userId}
        union
        select id from ${people} where organization_id = ${orgId} and assigned_leader_id = ${userId} and deleted_at is null and created_at > now() - interval '60 days'
      ) x`);
    return Number(r?.n ?? 0);
  };
  for (const pool of [
    async () => (await membersWithRoleKey(tx, orgId, "followup_team")).map((r) => r.userId),
    async () => (await membersWithRoleKey(tx, orgId, "followup_leader")).map((r) => r.userId),
    () => followUpLeaders(tx, orgId),
  ]) {
    const ids = await pool();
    if (ids.length === 0) continue;
    let best: { id: string; n: number } | null = null;
    for (const id of ids) {
      const n = await load(id);
      if (!best || n < best.n) best = { id, n };
    }
    return best!.id;
  }
  return null;
}

/** Records the follow-up person on the profile ("Follow-up person") when none is set yet. */
export async function attachFollowUpPerson(tx: Tx, orgId: string, personId: string, userId: string) {
  await tx
    .update(people)
    .set({ assignedLeaderId: userId })
    .where(and(eq(people.id, personId), eq(people.organizationId, orgId), isNull(people.assignedLeaderId)));
}

/** Users who can coordinate follow-up (hold followup.assign, or are owners). */
export async function followUpLeaders(tx: Tx, orgId: string) {
  const rows = await tx
    .selectDistinct({ userId: organizationMemberships.userId })
    .from(organizationMemberships)
    .innerJoin(roles, eq(roles.id, organizationMemberships.roleId))
    .leftJoin(rolePermissions, and(eq(rolePermissions.roleId, roles.id), eq(rolePermissions.permissionKey, "followup.assign")))
    .where(
      and(
        eq(organizationMemberships.organizationId, orgId),
        eq(organizationMemberships.status, "active"),
        or(eq(roles.isOwner, true), sql`${rolePermissions.permissionKey} is not null`),
      ),
    )
    .limit(10);
  return rows.map((r) => r.userId);
}

export async function runAutomations(
  ctx: Ctx,
  tx: Tx,
  trigger: "visitor_created",
  subject: { personId: string; followUpId: string; wantsContact: boolean },
) {
  const list = await tx
    .select()
    .from(automations)
    .where(and(eq(automations.organizationId, ctx.orgId), eq(automations.trigger, trigger), eq(automations.isEnabled, true)));
  for (const a of list) {
    for (const step of a.steps) await runStep(ctx, tx, a, step, subject);
  }
}

export async function runStep(
  ctx: Ctx,
  tx: Tx,
  automation: { id: string; cursor: number },
  step: AutomationStep,
  subject: { personId: string; followUpId: string; wantsContact: boolean },
) {
  const [fu] = await tx
    .select()
    .from(followUps)
    .where(and(eq(followUps.id, subject.followUpId), eq(followUps.organizationId, ctx.orgId)))
    .limit(1);
  if (!fu) return;
  const sys: Ctx = { ...ctx, can: () => true, require: () => {} };
  switch (step.type) {
    case "assign_round_robin": {
      if (fu.assignedToId) return;
      // Leaders delegate: when the church has a Follow-Up Team, new people go to the least-busy team member.
      if (!step.roleKey || step.roleKey === "followup_leader" || step.roleKey === "followup_team") {
        const worker = await pickFollowUpWorker(tx, ctx.orgId);
        if (worker) await tx.update(followUps).set({ assignedToId: worker }).where(eq(followUps.id, fu.id));
        return;
      }
      const candidates = await membersWithRoleKey(tx, ctx.orgId, step.roleKey);
      if (candidates.length === 0) {
        const worker = await pickFollowUpWorker(tx, ctx.orgId);
        if (worker) await tx.update(followUps).set({ assignedToId: worker }).where(eq(followUps.id, fu.id));
        return;
      }
      const pick = candidates[automation.cursor % candidates.length]!;
      await tx.update(automations).set({ cursor: automation.cursor + 1 }).where(eq(automations.id, automation.id));
      automation.cursor += 1;
      await tx.update(followUps).set({ assignedToId: pick.userId }).where(eq(followUps.id, fu.id));
      return;
    }
    case "send_template": {
      if (!subject.wantsContact) return;
      if (step.delayHours && step.delayHours > 0) {
        await enqueueJob(
          tx,
          ctx.orgId,
          "automation_step",
          { automationId: automation.id, step: { ...step, delayHours: 0 }, subject },
          new Date(Date.now() + step.delayHours * 3600_000),
          // One delayed welcome per automation, template and journey, however often this runs.
          { dedupeKey: `automation:${automation.id}:send_template:${step.templateKey}:${subject.followUpId}` },
        );
        return;
      }
      await sendTemplateByKey(sys, tx, subject.personId, step.templateKey);
      return;
    }
    case "create_task": {
      await tx.insert(followUpTasks).values({
        organizationId: ctx.orgId,
        followUpId: fu.id,
        personId: fu.personId,
        title: step.title,
        method: step.method,
        assignedToId: fu.assignedToId,
        dueAt: new Date(Date.now() + step.dueInHours * 3600_000),
        createdById: ctx.userId,
      });
      return;
    }
    case "notify_assignee": {
      if (!fu.assignedToId) return;
      const person = await findPersonOrThrow(tx, ctx.orgId, fu.personId);
      await notify(tx, ctx.orgId, {
        userId: fu.assignedToId,
        type: "followup.assigned",
        title: `New visitor: ${displayName(person)}`,
        body: "You've been assigned to welcome them. A follow-up task is waiting for you.",
        href: `/people/${person.id}`,
      });
      return;
    }
  }
}

/* ─────────────────────────── Journey board ─────────────────────────── */

export async function listJourney(ctx: Ctx, opts: { mine?: boolean; q?: string } = {}) {
  ctx.require("followup.view");
  return ctx.run(async (tx) => {
    const stages = await listStages(ctx, tx);
    const rows = await tx
      .select({
        id: followUps.id,
        stageId: followUps.stageId,
        visitDate: followUps.visitDate,
        source: followUps.source,
        lastContactAt: followUps.lastContactAt,
        personId: people.id,
        firstName: people.firstName,
        lastName: people.lastName,
        phone: people.phone,
        assignedToId: followUps.assignedToId,
        assigneeName: users.name,
        nextDue: sql<Date | null>`(select min(${followUpTasks.dueAt}) from ${followUpTasks} where ${q(followUpTasks.followUpId)} = ${q(followUps.id)} and ${q(followUpTasks.status)} = 'pending')`,
      })
      .from(followUps)
      .innerJoin(people, eq(people.id, followUps.personId))
      .leftJoin(users, eq(users.id, followUps.assignedToId))
      .where(
        and(
          eq(followUps.organizationId, ctx.orgId),
          eq(followUps.status, "active"),
          isNull(people.deletedAt),
          (opts.mine || !ctx.can("followup.assign")) && ctx.userId ? eq(followUps.assignedToId, ctx.userId) : undefined,
          opts.q ? sql`lower(${people.firstName} || ' ' || ${people.lastName}) like ${`%${opts.q.toLowerCase().slice(0, 80)}%`}` : undefined,
        ),
      )
      .orderBy(desc(followUps.visitDate))
      .limit(500);
    return { stages, items: rows };
  });
}

export async function getFollowUpForPerson(ctx: Ctx, personId: string) {
  ctx.require("followup.view");
  ensureId(personId, "that person");
  return ctx.run(async (tx) => {
    const [fu] = await tx
      .select({
        id: followUps.id,
        stageId: followUps.stageId,
        status: followUps.status,
        source: followUps.source,
        howHeard: followUps.howHeard,
        wantsContact: followUps.wantsContact,
        wantsGroup: followUps.wantsGroup,
        visitDate: followUps.visitDate,
        assignedToId: followUps.assignedToId,
        assigneeName: users.name,
      })
      .from(followUps)
      .leftJoin(users, eq(users.id, followUps.assignedToId))
      .where(and(eq(followUps.personId, personId), eq(followUps.organizationId, ctx.orgId)))
      .orderBy(desc(followUps.createdAt))
      .limit(1);
    const stages = await listStages(ctx, tx);
    const tasks = await tx
      .select({
        id: followUpTasks.id,
        title: followUpTasks.title,
        method: followUpTasks.method,
        dueAt: followUpTasks.dueAt,
        status: followUpTasks.status,
        outcome: followUpTasks.outcome,
        completedAt: followUpTasks.completedAt,
        assignedToId: followUpTasks.assignedToId,
        assigneeName: users.name,
      })
      .from(followUpTasks)
      .leftJoin(users, eq(users.id, followUpTasks.assignedToId))
      .where(and(eq(followUpTasks.personId, personId), eq(followUpTasks.organizationId, ctx.orgId)))
      .orderBy(desc(followUpTasks.dueAt))
      .limit(20);
    return { followUp: fu ?? null, stages, tasks };
  });
}

async function loadFollowUp(tx: Tx, orgId: string, id: string) {
  ensureId(id, "that follow-up");
  const [fu] = await tx
    .select()
    .from(followUps)
    .where(and(eq(followUps.id, id), eq(followUps.organizationId, orgId)))
    .limit(1);
  if (!fu) throw new NotFoundError("We couldn't find that follow-up.");
  return fu;
}

export async function moveStage(ctx: Ctx, followUpId: string, stageId: string) {
  ctx.require("followup.edit");
  ensureId(stageId, "that stage");
  await ctx.run(async (tx) => {
    const fu = await loadFollowUp(tx, ctx.orgId, followUpId);
    const stages = await listStages(ctx, tx);
    const stage = stages.find((s) => s.id === stageId);
    if (!stage) throw new NotFoundError("We couldn't find that stage.");
    if (fu.stageId === stage.id) return;
    await tx
      .update(followUps)
      .set({
        stageId: stage.id,
        status: stage.isFinal ? "completed" : "active",
        completedAt: stage.isFinal ? new Date() : null,
      })
      .where(eq(followUps.id, fu.id));
    if (stage.isFinal) {
      await tx
        .update(people)
        .set({ status: "member", joinedAt: sql`coalesce(${people.joinedAt}, current_date)` })
        .where(and(eq(people.id, fu.personId), eq(people.organizationId, ctx.orgId)));
    } else if (await reachesMilestone(tx, ctx.orgId, stage.position, "returned")) {
      await tx
        .update(people)
        .set({ status: "regular" })
        .where(and(eq(people.id, fu.personId), eq(people.organizationId, ctx.orgId), eq(people.status, "visitor")));
    }
    await recordActivity(tx, ctx, {
      personId: fu.personId,
      type: "journey",
      summary: `Journey moved to ${stage.name}`,
      permission: "followup.view",
      resourceType: "follow_up",
      resourceId: fu.id,
    });
  });
}

export async function assignFollowUp(ctx: Ctx, followUpId: string, userId: string) {
  ctx.require("followup.assign");
  await ctx.run(async (tx) => {
    const fu = await loadFollowUp(tx, ctx.orgId, followUpId);
    await assertTeamMember(tx, ctx.orgId, userId);
    await tx.update(followUps).set({ assignedToId: userId }).where(eq(followUps.id, fu.id));
    await tx
      .update(followUpTasks)
      .set({ assignedToId: userId })
      .where(and(eq(followUpTasks.followUpId, fu.id), eq(followUpTasks.status, "pending")));
    const person = await findPersonOrThrow(tx, ctx.orgId, fu.personId);
    if (userId !== ctx.userId) {
      await notify(tx, ctx.orgId, {
        userId,
        type: "followup.assigned",
        title: `${displayName(person)} is yours to follow up`,
        href: `/people/${person.id}`,
      });
    }
    await recordActivity(tx, ctx, {
      personId: fu.personId,
      type: "assignment",
      summary: "Follow-up reassigned",
      permission: "followup.view",
      resourceType: "follow_up",
      resourceId: fu.id,
    });
  });
}

/* ─────────────────────────── Tasks ─────────────────────────── */

export const taskInput = z.object({
  personId: z.uuid(),
  title: z.string().trim().min(2, "Give the task a short title").max(120),
  method: z.enum(["whatsapp", "call", "sms", "email", "visit", "in_person"]).default("whatsapp"),
  dueAt: z.coerce.date(),
  assignedToId: z.uuid().nullish(),
});

export async function createTask(ctx: Ctx, raw: z.input<typeof taskInput>) {
  ctx.require("followup.create");
  const input = taskInput.parse(raw);
  return ctx.run(async (tx) => {
    const person = await findPersonOrThrow(tx, ctx.orgId, input.personId);
    const assignee = input.assignedToId ?? ctx.userId;
    if (assignee !== ctx.userId) ctx.require("followup.assign");
    await assertTeamMember(tx, ctx.orgId, assignee);
    const [fu] = await tx
      .select({ id: followUps.id })
      .from(followUps)
      .where(and(eq(followUps.personId, person.id), eq(followUps.organizationId, ctx.orgId), eq(followUps.status, "active")))
      .limit(1);
    const [task] = await tx
      .insert(followUpTasks)
      .values({
        organizationId: ctx.orgId,
        followUpId: fu?.id ?? null,
        personId: person.id,
        title: input.title,
        method: input.method,
        dueAt: input.dueAt,
        assignedToId: assignee,
        createdById: ctx.userId,
      })
      .returning();
    if (assignee && assignee !== ctx.userId) {
      await notify(tx, ctx.orgId, {
        userId: assignee,
        type: "followup.assigned",
        title: `${input.title}: ${displayName(person)}`,
        href: `/follow-up`,
      });
    }
    return task!;
  });
}

async function loadTask(tx: Tx, orgId: string, id: string) {
  ensureId(id, "that task");
  const [t] = await tx
    .select()
    .from(followUpTasks)
    .where(and(eq(followUpTasks.id, id), eq(followUpTasks.organizationId, orgId)))
    .limit(1);
  if (!t) throw new NotFoundError("We couldn't find that task.");
  return t;
}

/**
 * Completes a task. Team members may complete their own tasks; completing
 * someone else's requires followup.assign.
 *
 * `result` records what happened. Outcomes that reached the person update the
 * journey's last contact and may advance it; attempts (no answer, voicemail,
 * wrong number) don't. "Wrong number" flags the phone on the profile. A next
 * try is scheduled when `nextInDays` is given, or by default for outcomes that
 * suggest one.
 */
export async function completeTask(
  ctx: Ctx,
  taskId: string,
  input: { outcome?: string; result?: string | null; advance?: boolean; nextInDays?: number | null },
) {
  ctx.require("followup.complete");
  const result = input.result ? outcomeOf(input.result) : undefined;
  if (input.result && !result) throw new ValidationError("Choose what happened.");
  return ctx.run(async (tx) => {
    const task = await loadTask(tx, ctx.orgId, taskId);
    if (task.status !== "pending") throw new ValidationError("This task is already closed.");
    if (task.assignedToId !== ctx.userId && !ctx.can("followup.assign")) {
      throw new ForbiddenError("This task belongs to someone else. Ask a follow-up leader to reassign it.");
    }
    const outcome = input.outcome?.trim().slice(0, 1000) || null;
    const contact = result ? result.contact : true;
    const now = new Date();
    await tx
      .update(followUpTasks)
      .set({ status: "completed", completedAt: now, completedById: ctx.userId, outcome, result: result?.key ?? null })
      .where(eq(followUpTasks.id, task.id));
    await recordActivity(tx, ctx, {
      personId: task.personId,
      type: "followup.completed",
      summary: `Follow-up completed — ${task.title}${result ? `: ${result.label}` : ""}`,
      permission: "followup.view",
      resourceType: "task",
      resourceId: task.id,
    });
    if (result?.key === "wrong_number") {
      await tx.update(people).set({ phoneFlaggedAt: now }).where(and(eq(people.id, task.personId), eq(people.organizationId, ctx.orgId)));
    }
    const nextInDays = input.nextInDays === undefined ? (result?.next?.days ?? null) : input.nextInDays;
    const nextTitle = result?.next?.title ?? "Check in again";
    const fu = task.followUpId ? await loadFollowUp(tx, ctx.orgId, task.followUpId) : null;
    if (fu && contact) {
      await tx.update(followUps).set({ lastContactAt: now }).where(eq(followUps.id, fu.id));
      if (input.advance) {
        const stages = await listStages(ctx, tx);
        const idx = stages.findIndex((s) => s.id === fu.stageId);
        const next = stages[idx + 1];
        if (next && !next.isFinal) {
          await tx.update(followUps).set({ stageId: next.id }).where(eq(followUps.id, fu.id));
          await recordActivity(tx, ctx, {
            personId: fu.personId,
            type: "journey",
            summary: `Journey moved to ${next.name}`,
            permission: "followup.view",
            resourceType: "follow_up",
            resourceId: fu.id,
          });
        }
      }
    }
    let nextTask: { id: string } | null = null;
    if (nextInDays && nextInDays > 0 && nextInDays <= 90 && (fu || result?.next)) {
      [nextTask] = await tx
        .insert(followUpTasks)
        .values({
          organizationId: ctx.orgId,
          followUpId: fu?.id ?? null,
          personId: task.personId,
          title: nextTitle,
          method: task.method,
          dueAt: new Date(now.getTime() + nextInDays * 86400_000),
          assignedToId: task.assignedToId,
          createdById: ctx.userId,
        })
        .returning({ id: followUpTasks.id });
    }
    return { personId: task.personId, nextTaskId: nextTask?.id ?? null };
  });
}

export async function rescheduleTask(ctx: Ctx, taskId: string, dueAt: Date) {
  ctx.require("followup.edit");
  if (Number.isNaN(dueAt.getTime())) throw new ValidationError("Choose a valid date.");
  await ctx.run(async (tx) => {
    const task = await loadTask(tx, ctx.orgId, taskId);
    if (task.status !== "pending") throw new ValidationError("This task is already closed.");
    await tx.update(followUpTasks).set({ dueAt, overdueNotifiedAt: null, escalatedAt: null }).where(eq(followUpTasks.id, task.id));
  });
}

export async function reassignTask(ctx: Ctx, taskId: string, userId: string) {
  ctx.require("followup.assign");
  await ctx.run(async (tx) => {
    const task = await loadTask(tx, ctx.orgId, taskId);
    await assertTeamMember(tx, ctx.orgId, userId);
    await tx.update(followUpTasks).set({ assignedToId: userId, overdueNotifiedAt: null, escalatedAt: null }).where(eq(followUpTasks.id, task.id));
    const person = await findPersonOrThrow(tx, ctx.orgId, task.personId);
    await notify(tx, ctx.orgId, {
      userId,
      type: "followup.assigned",
      title: `${task.title}: ${displayName(person)}`,
      body: "This follow-up was reassigned to you.",
      href: `/follow-up`,
    });
  });
}

/**
 * Cancels a follow-up that is no longer needed (e.g. they've moved away, or
 * someone else already spoke to them). Team members can cancel their own;
 * leaders who assign follow-ups can cancel anyone's. The reason goes on the
 * person's timeline.
 */
export async function cancelTask(ctx: Ctx, taskId: string, reason?: string | null) {
  ctx.require("followup.edit");
  const why = reason?.trim().slice(0, 300) || null;
  return ctx.run(async (tx) => {
    const task = await loadTask(tx, ctx.orgId, taskId);
    if (task.status !== "pending") throw new ValidationError("This follow-up is already closed.");
    if (task.assignedToId !== ctx.userId && !ctx.can("followup.assign")) {
      throw new ForbiddenError("You can cancel follow-ups assigned to you. Ask your follow-up leader to cancel this one.");
    }
    await tx
      .update(followUpTasks)
      .set({ status: "cancelled", outcome: why, completedAt: new Date(), completedById: ctx.userId })
      .where(eq(followUpTasks.id, task.id));
    await recordActivity(tx, ctx, {
      personId: task.personId,
      type: "followup.cancelled",
      summary: `Follow-up cancelled — ${task.title}${why ? `: ${why}` : ""}`,
      permission: "followup.view",
      resourceType: "task",
      resourceId: task.id,
    });
    return { personId: task.personId };
  });
}

export type TaskScope = "mine" | "all" | "overdue" | "unassigned" | "escalated";

export async function listTasks(ctx: Ctx, scope: TaskScope = "mine", limit = 50) {
  ctx.require("followup.view");
  const now = new Date();
  return ctx.run((tx) =>
    tx
      .select({
        id: followUpTasks.id,
        title: followUpTasks.title,
        method: followUpTasks.method,
        dueAt: followUpTasks.dueAt,
        status: followUpTasks.status,
        personId: people.id,
        firstName: people.firstName,
        lastName: people.lastName,
        phone: people.phone,
        assignedToId: followUpTasks.assignedToId,
        assigneeName: users.name,
      })
      .from(followUpTasks)
      .innerJoin(people, eq(people.id, followUpTasks.personId))
      .leftJoin(users, eq(users.id, followUpTasks.assignedToId))
      .where(
        and(
          eq(followUpTasks.organizationId, ctx.orgId),
          eq(followUpTasks.status, "pending"),
          isNull(people.deletedAt),
          scope === "mine" && ctx.userId ? eq(followUpTasks.assignedToId, ctx.userId) : undefined,
          scope === "overdue" ? lt(followUpTasks.dueAt, now) : undefined,
          scope === "unassigned" ? isNull(followUpTasks.assignedToId) : undefined,
          scope === "escalated" ? isNotNull(followUpTasks.escalatedAt) : undefined,
        ),
      )
      .orderBy(asc(followUpTasks.dueAt))
      .limit(Math.min(limit, 200)),
  );
}

/** Cron: notifies assignees and follow-up leaders about newly overdue tasks (once per task). */
export async function processOverdueTasks(ctx: Ctx) {
  return ctx.run(async (tx) => {
    const overdue = await tx
      .select({
        id: followUpTasks.id,
        title: followUpTasks.title,
        assignedToId: followUpTasks.assignedToId,
        personId: followUpTasks.personId,
        firstName: people.firstName,
        lastName: people.lastName,
      })
      .from(followUpTasks)
      .innerJoin(people, eq(people.id, followUpTasks.personId))
      .where(
        and(
          eq(followUpTasks.organizationId, ctx.orgId),
          eq(followUpTasks.status, "pending"),
          lt(followUpTasks.dueAt, new Date()),
          isNull(followUpTasks.overdueNotifiedAt),
        ),
      )
      .limit(200);
    if (overdue.length === 0) return 0;
    const leaders = await followUpLeaders(tx, ctx.orgId);
    for (const t of overdue) {
      const name = `${t.firstName} ${t.lastName}`.trim();
      const recipients = new Set([t.assignedToId, ...leaders].filter(Boolean) as string[]);
      for (const userId of recipients) {
        await notify(tx, ctx.orgId, {
          userId,
          type: "followup.overdue",
          title: `Follow-up overdue: ${name}`,
          body: userId === t.assignedToId ? `"${t.title}" is past due. A quick message goes a long way.` : `"${t.title}" is past due.`,
          href: `/people/${t.personId}`,
        });
      }
    }
    await tx
      .update(followUpTasks)
      .set({ overdueNotifiedAt: new Date() })
      .where(inArray(followUpTasks.id, overdue.map((o) => o.id)));
    return overdue.length;
  });
}

/**
 * Cron: a follow-up still not done `escalateAfterHours` after it was due is
 * escalated to the follow-up leaders, once. Rescheduling or reassigning it
 * clears the escalation.
 */
export async function processEscalations(ctx: Ctx) {
  return ctx.run(async (tx) => {
    const late = await tx
      .select({
        id: followUpTasks.id,
        title: followUpTasks.title,
        personId: followUpTasks.personId,
        firstName: people.firstName,
        lastName: people.lastName,
        assigneeName: users.name,
      })
      .from(followUpTasks)
      .innerJoin(people, eq(people.id, followUpTasks.personId))
      .innerJoin(organizationSettings, eq(organizationSettings.organizationId, followUpTasks.organizationId))
      .leftJoin(users, eq(users.id, followUpTasks.assignedToId))
      .where(
        and(
          eq(followUpTasks.organizationId, ctx.orgId),
          eq(followUpTasks.status, "pending"),
          isNull(followUpTasks.escalatedAt),
          isNull(people.deletedAt),
          sql`${followUpTasks.dueAt} < now() - make_interval(hours => ${organizationSettings.escalateAfterHours})`,
        ),
      )
      .limit(200);
    if (late.length === 0) return 0;
    const leaders = await followUpLeaders(tx, ctx.orgId);
    for (const t of late) {
      const name = `${t.firstName} ${t.lastName}`.trim();
      for (const userId of leaders) {
        await notify(tx, ctx.orgId, {
          userId,
          type: "followup.overdue",
          title: `Needs a hand: ${name}`,
          body: `"${t.title}" is well past due${t.assigneeName ? ` (with ${t.assigneeName})` : " and no one has it"}. Reassign it or check in with the team.`,
          href: `/follow-up?view=tasks&scope=escalated`,
        });
      }
    }
    await tx
      .update(followUpTasks)
      .set({ escalatedAt: new Date() })
      .where(inArray(followUpTasks.id, late.map((t) => t.id)));
    return late.length;
  });
}

/**
 * Today's calls for the signed-in team member: their pending follow-ups due
 * by the end of today (church time), oldest first, each with how to reach
 * them, the stage's call script and what happened last time.
 */
export async function callQueue(ctx: Ctx) {
  ctx.require("followup.view");
  return ctx.run(async (tx) => {
    const { today, timezone } = await churchCalendar(tx, ctx.orgId);
    const endOfToday = zonedToUtc(`${addDays(today, 1)}T00:00`, timezone) ?? new Date();
    const rows = await tx
      .select({
        id: followUpTasks.id,
        title: followUpTasks.title,
        method: followUpTasks.method,
        dueAt: followUpTasks.dueAt,
        assignedToId: followUpTasks.assignedToId,
        personId: people.id,
        firstName: people.firstName,
        lastName: people.lastName,
        preferredName: people.preferredName,
        phone: people.phone,
        phoneFlaggedAt: people.phoneFlaggedAt,
        stageName: followUpStages.name,
        script: followUpStages.script,
      })
      .from(followUpTasks)
      .innerJoin(people, eq(people.id, followUpTasks.personId))
      .leftJoin(followUps, eq(followUps.id, followUpTasks.followUpId))
      .leftJoin(followUpStages, eq(followUpStages.id, followUps.stageId))
      .where(
        and(
          eq(followUpTasks.organizationId, ctx.orgId),
          eq(followUpTasks.status, "pending"),
          eq(followUpTasks.assignedToId, ctx.userId ?? sql`null`),
          lt(followUpTasks.dueAt, endOfToday),
          isNull(people.deletedAt),
        ),
      )
      .orderBy(asc(followUpTasks.dueAt))
      .limit(100);
    const ids = [...new Set(rows.map((r) => r.personId))];
    const history = ids.length
      ? await tx
          .select({
            personId: followUpTasks.personId,
            title: followUpTasks.title,
            result: followUpTasks.result,
            outcome: followUpTasks.outcome,
            completedAt: followUpTasks.completedAt,
            byName: users.name,
          })
          .from(followUpTasks)
          .leftJoin(users, eq(users.id, followUpTasks.completedById))
          .where(and(eq(followUpTasks.organizationId, ctx.orgId), inArray(followUpTasks.personId, ids), eq(followUpTasks.status, "completed")))
          .orderBy(desc(followUpTasks.completedAt))
          .limit(ids.length * 3 + 20)
      : [];
    return rows.map((r) => ({ ...r, history: history.filter((h) => h.personId === r.personId).slice(0, 3) }));
  });
}

/** Saves the call script shown on the call list for each stage. */
export async function saveStageScripts(ctx: Ctx, scripts: { id: string; script: string | null }[]) {
  ctx.require("organization.manage");
  await ctx.run(async (tx) => {
    for (const s of scripts) {
      ensureId(s.id, "that stage");
      await tx
        .update(followUpStages)
        .set({ script: s.script?.trim().slice(0, 2000) || null })
        .where(and(eq(followUpStages.id, s.id), eq(followUpStages.organizationId, ctx.orgId)));
    }
  });
}

const CONTACT_RESULTS = TASK_OUTCOMES.filter((o) => o.contact).map((o) => o.key);

/**
 * For follow-up leaders: each person carrying follow-ups, with their open
 * journeys and tasks, what's overdue, and what they completed since `since`
 * and how those went.
 */
export async function followUpWorkerReport(ctx: Ctx, since: Date) {
  ctx.require("followup.assign");
  return ctx.run(async (tx) => {
    const open = await tx
      .select({
        userId: followUpTasks.assignedToId,
        open: sql<number>`count(*)::int`,
        overdue: sql<number>`count(*) filter (where ${followUpTasks.dueAt} < now())::int`,
        escalated: sql<number>`count(*) filter (where ${followUpTasks.escalatedAt} is not null)::int`,
      })
      .from(followUpTasks)
      .where(and(eq(followUpTasks.organizationId, ctx.orgId), eq(followUpTasks.status, "pending"), isNotNull(followUpTasks.assignedToId)))
      .groupBy(followUpTasks.assignedToId);
    const done = await tx
      .select({ userId: followUpTasks.completedById, result: followUpTasks.result, n: sql<number>`count(*)::int` })
      .from(followUpTasks)
      .where(and(eq(followUpTasks.organizationId, ctx.orgId), eq(followUpTasks.status, "completed"), gt(followUpTasks.completedAt, since), isNotNull(followUpTasks.completedById)))
      .groupBy(followUpTasks.completedById, followUpTasks.result);
    const journeys = await tx
      .select({ userId: followUps.assignedToId, n: sql<number>`count(*)::int` })
      .from(followUps)
      .where(and(eq(followUps.organizationId, ctx.orgId), eq(followUps.status, "active"), isNotNull(followUps.assignedToId)))
      .groupBy(followUps.assignedToId);
    const userIds = [...new Set([...open, ...done, ...journeys].map((r) => r.userId!))];
    const names = userIds.length ? await tx.select({ id: users.id, name: users.name }).from(users).where(inArray(users.id, userIds)) : [];
    return userIds
      .map((id) => {
        const mine = done.filter((d) => d.userId === id);
        const results: Record<string, number> = {};
        for (const d of mine) results[d.result ?? "unrecorded"] = (results[d.result ?? "unrecorded"] ?? 0) + d.n;
        const completed = mine.reduce((a, d) => a + d.n, 0);
        const reached = mine.filter((d) => !d.result || CONTACT_RESULTS.includes(d.result as never)).reduce((a, d) => a + d.n, 0);
        const o = open.find((r) => r.userId === id);
        return {
          userId: id,
          name: names.find((n) => n.id === id)?.name ?? "Former team member",
          journeys: journeys.find((j) => j.userId === id)?.n ?? 0,
          open: o?.open ?? 0,
          overdue: o?.overdue ?? 0,
          escalated: o?.escalated ?? 0,
          completed,
          reached,
          results,
        };
      })
      .sort((a, b) => b.overdue - a.overdue || b.open - a.open || a.name.localeCompare(b.name));
  });
}

export async function followUpStats(ctx: Ctx, since: Date) {
  ctx.require("followup.view");
  return ctx.run(async (tx) => {
    const [visitors] = await tx
      .select({ n: count() })
      .from(followUps)
      .where(and(eq(followUps.organizationId, ctx.orgId), gt(followUps.createdAt, since)));
    const [completed] = await tx
      .select({ n: count() })
      .from(followUpTasks)
      .where(and(eq(followUpTasks.organizationId, ctx.orgId), eq(followUpTasks.status, "completed"), gt(followUpTasks.completedAt, since)));
    const [overdue] = await tx
      .select({ n: count() })
      .from(followUpTasks)
      .where(and(eq(followUpTasks.organizationId, ctx.orgId), eq(followUpTasks.status, "pending"), lt(followUpTasks.dueAt, new Date())));
    return { visitors: visitors?.n ?? 0, completed: completed?.n ?? 0, overdue: overdue?.n ?? 0 };
  });
}

/* ─────────────────────────── The follow-up team ─────────────────────────── */

/** Follow-Up Leaders and their team, with how many active journeys each is carrying. For leaders (followup.assign). */
export async function followUpTeam(ctx: Ctx) {
  ctx.require("followup.assign");
  return ctx.run(async (tx) => {
    const rows = await tx
      .select({
        userId: users.id,
        name: users.name,
        roleKey: roles.systemKey,
        roleName: roles.name,
        active: sql<number>`(select count(*)::int from ${followUps} f where f.assigned_to_id = ${q(users.id)} and f.organization_id = ${ctx.orgId} and f.status = 'active')`,
      })
      .from(organizationMemberships)
      .innerJoin(users, eq(users.id, organizationMemberships.userId))
      .innerJoin(roles, eq(roles.id, organizationMemberships.roleId))
      .where(
        and(
          eq(organizationMemberships.organizationId, ctx.orgId),
          eq(organizationMemberships.status, "active"),
          inArray(roles.systemKey, ["followup_leader", "followup_team"]),
        ),
      )
      .orderBy(asc(users.name));
    const unassigned = await tx.$count(followUps, and(eq(followUps.organizationId, ctx.orgId), eq(followUps.status, "active"), isNull(followUps.assignedToId)));
    return {
      leaders: rows.filter((r) => r.roleKey === "followup_leader"),
      members: rows.filter((r) => r.roleKey === "followup_team"),
      unassigned,
    };
  });
}

/** Gives every active journey with no one assigned to the least-busy follow-up team member. */
export async function assignAllUnassigned(ctx: Ctx) {
  ctx.require("followup.assign");
  return ctx.run(async (tx) => {
    const open = await tx
      .select({ id: followUps.id, personId: followUps.personId, firstName: people.firstName, lastName: people.lastName, preferredName: people.preferredName })
      .from(followUps)
      .innerJoin(people, eq(people.id, followUps.personId))
      .where(and(eq(followUps.organizationId, ctx.orgId), eq(followUps.status, "active"), isNull(followUps.assignedToId), isNull(people.deletedAt)))
      .limit(500);
    let n = 0;
    for (const fu of open) {
      const userId = await pickFollowUpWorker(tx, ctx.orgId);
      if (!userId) throw new ValidationError("There's no one on the follow-up team yet. Give someone the Follow-Up Team role in Administration → Team.");
      await tx.update(followUps).set({ assignedToId: userId }).where(eq(followUps.id, fu.id));
      await attachFollowUpPerson(tx, ctx.orgId, fu.personId, userId);
      if (userId !== ctx.userId) {
        await notify(tx, ctx.orgId, { userId, type: "followup.assigned", title: `${displayName(fu)} is yours to follow up`, href: `/people/${fu.personId}` });
      }
      n++;
    }
    return n;
  });
}
