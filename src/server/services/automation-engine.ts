import "server-only";
import { and, eq, inArray, sql } from "drizzle-orm";
import { AUTOMATION_TRIGGERS, type AutomationTrigger } from "@/lib/automations";
import { hasRealYear, todayIn, yearsSince } from "@/lib/dates";
import type { Ctx } from "@/server/authz/context";
import { runInTenant, type Tx } from "@/server/db";
import {
  automationRuns,
  automations,
  discipleshipParticipants,
  discipleshipPathways,
  followUpTasks,
  followUps,
  groupMembers,
  groups,
  organizationMemberships,
  people,
  roles,
  type AutomationConditions,
  type AutomationRunStep,
  type AutomationStep,
} from "@/server/db/schema";
import { NotFoundError } from "@/server/errors";
import { recordActivity } from "./activity";
import { pickFollowUpWorker } from "./followup";
import { enqueueJob } from "./jobs";
import { sendTemplateByKey } from "./messaging";
import { notify } from "./notifications";
import { displayName } from "./people";

/**
 * What an automation acts on: always a person, sometimes their follow-up
 * journey, and sometimes someone already responsible for them (the leader of
 * an absence review, for example).
 */
export type Subject = { personId: string; followUpId?: string | null; wantsContact?: boolean; assigneeId?: string | null };

type Automation = typeof automations.$inferSelect;
type Run = typeof automationRuns.$inferSelect;

/* ─────────────────────────── Conditions ─────────────────────────── */

type PersonFacts = { status: string; tags: string[]; dateOfBirth: string | null; groupKinds: string[] };

async function personFacts(tx: Tx, orgId: string, personId: string): Promise<PersonFacts | null> {
  const [p] = await tx
    .select({ status: people.status, tags: people.tags, dateOfBirth: people.dateOfBirth, deletedAt: people.deletedAt })
    .from(people)
    .where(and(eq(people.id, personId), eq(people.organizationId, orgId)));
  if (!p || p.deletedAt) return null;
  const kinds = await tx
    .selectDistinct({ kind: groups.kind })
    .from(groupMembers)
    .innerJoin(groups, eq(groups.id, groupMembers.groupId))
    .where(and(eq(groupMembers.personId, personId), eq(groups.organizationId, orgId)));
  return { status: p.status, tags: p.tags, dateOfBirth: p.dateOfBirth, groupKinds: kinds.map((k) => k.kind) };
}

/** Does this person meet every condition that is set? */
export function matches(c: AutomationConditions, p: PersonFacts, today: string): boolean {
  if (c.statuses?.length && !c.statuses.includes(p.status)) return false;
  if (c.tag && !p.tags.map((t) => t.toLowerCase()).includes(c.tag.toLowerCase())) return false;
  if (c.groupKind === "none" && p.groupKinds.length > 0) return false;
  if (c.groupKind && c.groupKind !== "none" && !p.groupKinds.includes(c.groupKind)) return false;
  if (c.ageMin != null || c.ageMax != null) {
    const age = p.dateOfBirth && hasRealYear(p.dateOfBirth) ? yearsSince(p.dateOfBirth, today) : NaN;
    // Unknown age (no birth year) never matches an age condition.
    if (!Number.isFinite(age) || age < 0) return false;
    if (c.ageMin != null && age < c.ageMin) return false;
    if (c.ageMax != null && age > c.ageMax) return false;
  }
  return true;
}

/* ─────────────────────────── Firing ─────────────────────────── */

/**
 * Runs every switched-on automation for this trigger whose conditions the
 * person meets, once per event: `eventKey` names the event (a journey, a
 * prayer request, a birthday in a given year…), and a second call with the
 * same key does nothing. Steps run in the caller's transaction, each in its
 * own savepoint, so a failing step is recorded without undoing the event that
 * fired it. Delayed messages are queued as jobs.
 */
export async function fireTrigger(ctx: Ctx, tx: Tx, trigger: AutomationTrigger, subject: Subject, eventKey: string) {
  const list = await tx
    .select()
    .from(automations)
    .where(and(eq(automations.organizationId, ctx.orgId), eq(automations.trigger, trigger), eq(automations.isEnabled, true)));
  if (list.length === 0) return 0;
  const facts = await personFacts(tx, ctx.orgId, subject.personId);
  if (!facts) return 0;
  const today = todayIn((await orgTimezone(tx, ctx.orgId)) ?? "Africa/Lagos");
  let ran = 0;
  for (const a of list) {
    if (!matches(a.conditions ?? {}, facts, today)) continue;
    const [run] = await tx
      .insert(automationRuns)
      .values({ organizationId: ctx.orgId, automationId: a.id, trigger, eventKey, personId: subject.personId, subject })
      .onConflictDoNothing()
      .returning();
    if (!run) continue;
    await executeSteps(ctx, tx, a, run, subject, a.steps.map((_, i) => i));
    ran++;
  }
  return ran;
}

async function orgTimezone(tx: Tx, orgId: string) {
  const rows = await tx.execute<{ timezone: string }>(sql`select timezone from organizations where id = ${orgId}`);
  return rows[0]?.timezone ?? null;
}

const nowIso = () => new Date().toISOString();

/** Runs the given steps of a run and records each result. */
async function executeSteps(ctx: Ctx, tx: Tx, a: Automation, run: Run, subject: Subject, indexes: number[], opts: { delayed?: boolean } = {}) {
  const log = new Map<number, AutomationRunStep>((run.log ?? []).map((l) => [l.index, l]));
  for (const i of indexes) {
    const step = a.steps[i];
    if (!step) continue;
    if (!opts.delayed && step.type === "send_template" && step.delayHours && step.delayHours > 0) {
      await enqueueJob(tx, ctx.orgId, "automation_run_step", { runId: run.id, index: i }, new Date(Date.now() + step.delayHours * 3600_000), {
        dedupeKey: `automation_run:${run.id}:${i}`,
      });
      log.set(i, { index: i, type: step.type, status: "scheduled", detail: `In ${step.delayHours} hour${step.delayHours === 1 ? "" : "s"}`, at: nowIso() });
      continue;
    }
    try {
      // A savepoint: if this step fails, its changes are undone and the rest carries on.
      const detail = await tx.transaction((sp) => runStep(ctx, sp, a, step, subject));
      log.set(i, { index: i, type: step.type, status: detail?.skipped ? "skipped" : "ok", detail: detail?.detail, at: nowIso() });
    } catch (e) {
      log.set(i, { index: i, type: step.type, status: "failed", detail: e instanceof Error ? e.message.slice(0, 300) : "Failed", at: nowIso() });
    }
  }
  const entries = [...log.values()].sort((x, y) => x.index - y.index);
  const status = entries.some((l) => l.status === "failed") ? "failed" : "ok";
  await tx.update(automationRuns).set({ log: entries, status }).where(eq(automationRuns.id, run.id));
  return status;
}

/** The worker: a delayed step is due. A switched-off automation does nothing. */
export async function runDelayedStep(orgId: string, runId: string, index: number) {
  const ctx = systemLike(orgId);
  await runInTenant(orgId, null, async (tx) => {
    const [run] = await tx.select().from(automationRuns).where(and(eq(automationRuns.id, runId), eq(automationRuns.organizationId, orgId)));
    if (!run) return;
    const [a] = await tx.select().from(automations).where(eq(automations.id, run.automationId));
    if (!a) return;
    if (!a.isEnabled) {
      const log = (run.log ?? []).map((l) => (l.index === index ? { ...l, status: "skipped" as const, detail: "The automation was switched off", at: nowIso() } : l));
      await tx.update(automationRuns).set({ log }).where(eq(automationRuns.id, run.id));
      return;
    }
    await executeSteps(ctx, tx, a, run, run.subject as Subject, [index], { delayed: true });
  });
}

/** Runs the failed steps of a run again. Steps that worked are not repeated, so nobody gets a message twice. */
export async function retryRun(ctx: Ctx, runId: string) {
  ctx.require("automations.manage");
  return ctx.run(async (tx) => {
    const [run] = await tx.select().from(automationRuns).where(and(eq(automationRuns.id, runId), eq(automationRuns.organizationId, ctx.orgId)));
    if (!run) throw new NotFoundError("We couldn't find that run.");
    const failed = (run.log ?? []).filter((l) => l.status === "failed").map((l) => l.index);
    if (failed.length === 0) return run.status;
    const [a] = await tx.select().from(automations).where(eq(automations.id, run.automationId));
    if (!a) throw new NotFoundError("That automation no longer exists.");
    return executeSteps(systemLike(ctx.orgId, ctx.userId), tx, a, run, run.subject as Subject, failed, { delayed: true });
  });
}

/** Automations act for the church, not for whoever triggered them. */
function systemLike(orgId: string, userId: string | null = null): Ctx {
  return { orgId, userId, can: () => true, require: () => {}, run: (fn) => runInTenant(orgId, null, fn) };
}

/* ─────────────────────────── Steps ─────────────────────────── */

async function membersWithRole(tx: Tx, orgId: string, roleKey: string) {
  const rows = await tx
    .select({ userId: organizationMemberships.userId })
    .from(organizationMemberships)
    .innerJoin(roles, eq(roles.id, organizationMemberships.roleId))
    .where(and(eq(organizationMemberships.organizationId, orgId), eq(organizationMemberships.status, "active"), eq(roles.systemKey, roleKey)))
    .orderBy(organizationMemberships.joinedAt);
  return rows.map((r) => r.userId);
}

const triggerLabel = (t: string) => AUTOMATION_TRIGGERS.find((x) => x.key === t)?.short ?? "Automation";

/**
 * One step. Returns a short note for the run history, or `skipped` when there
 * was nothing to do (for example, the journey already had someone assigned).
 * Exported for jobs queued before the studio existed.
 */
export async function runStep(
  ctx: Ctx,
  tx: Tx,
  automation: { id: string; cursor: number; trigger?: string },
  step: AutomationStep,
  subject: Subject,
): Promise<{ detail?: string; skipped?: boolean } | void> {
  const sys = systemLike(ctx.orgId, ctx.userId);
  const [person] = await tx.select().from(people).where(and(eq(people.id, subject.personId), eq(people.organizationId, ctx.orgId)));
  if (!person || person.deletedAt) return { skipped: true, detail: "This person was removed" };
  const [fu] = subject.followUpId
    ? await tx.select().from(followUps).where(and(eq(followUps.id, subject.followUpId), eq(followUps.organizationId, ctx.orgId)))
    : await tx.select().from(followUps).where(and(eq(followUps.personId, person.id), eq(followUps.organizationId, ctx.orgId), eq(followUps.status, "active"))).limit(1);
  const responsible = () => subject.assigneeId ?? fu?.assignedToId ?? person.assignedLeaderId ?? null;

  switch (step.type) {
    case "assign_round_robin": {
      const current = fu ? fu.assignedToId : person.assignedLeaderId;
      if (current) return { skipped: true, detail: "Already has someone" };
      let pick: string | null = null;
      // Leaders delegate: follow-up goes to the least-busy Follow-Up Team member.
      if (!step.roleKey || step.roleKey === "followup_leader" || step.roleKey === "followup_team") pick = await pickFollowUpWorker(tx, ctx.orgId);
      if (!pick) {
        const candidates = step.roleKey ? await membersWithRole(tx, ctx.orgId, step.roleKey) : [];
        if (candidates.length) {
          pick = candidates[automation.cursor % candidates.length]!;
          await tx.update(automations).set({ cursor: automation.cursor + 1 }).where(eq(automations.id, automation.id));
          automation.cursor += 1;
        } else pick = await pickFollowUpWorker(tx, ctx.orgId);
      }
      if (!pick) throw new Error("No one has that role yet");
      if (fu) await tx.update(followUps).set({ assignedToId: pick }).where(eq(followUps.id, fu.id));
      else await tx.update(people).set({ assignedLeaderId: pick }).where(eq(people.id, person.id));
      return { detail: "Assigned" };
    }
    case "send_template": {
      if (subject.wantsContact === false) return { skipped: true, detail: "They asked not to be contacted" };
      const msg = await sendTemplateByKey(sys, tx, person.id, step.templateKey);
      if (!msg) return { skipped: true, detail: "No way to reach them, or the template is missing" };
      if (msg.status === "not_sent") return { skipped: true, detail: msg.statusReason ?? "Not sent" };
      return { detail: `Message ${msg.status === "scheduled" ? "scheduled" : "queued"}` };
    }
    case "create_task": {
      await tx.insert(followUpTasks).values({
        organizationId: ctx.orgId,
        followUpId: fu?.id ?? null,
        personId: person.id,
        title: step.title,
        method: step.method,
        assignedToId: responsible(),
        dueAt: new Date(Date.now() + step.dueInHours * 3600_000),
        createdById: ctx.userId,
      });
      return { detail: responsible() ? "Task created" : "Task created (no one assigned yet)" };
    }
    case "notify_assignee": {
      const userId = responsible();
      if (!userId) return { skipped: true, detail: "No one is responsible for them yet" };
      const visitor = automation.trigger === "visitor_created" || (!automation.trigger && !!subject.followUpId);
      await notify(tx, ctx.orgId, {
        userId,
        type: visitor ? "followup.assigned" : "automation",
        title: visitor ? `New visitor: ${displayName(person)}` : `${triggerLabel(automation.trigger ?? "")}: ${displayName(person)}`,
        body: step.message || (visitor ? "You've been assigned to welcome them. A follow-up task is waiting for you." : undefined),
        href: `/people/${person.id}`,
      });
      return { detail: "Notified" };
    }
    case "notify_role": {
      const users = await membersWithRole(tx, ctx.orgId, step.roleKey);
      if (users.length === 0) return { skipped: true, detail: "No one has that role yet" };
      for (const userId of users.slice(0, 20)) {
        await notify(tx, ctx.orgId, {
          userId,
          type: "automation",
          title: `${triggerLabel(automation.trigger ?? "")}: ${displayName(person)}`,
          body: step.message || undefined,
          href: `/people/${person.id}`,
        });
      }
      return { detail: `Notified ${users.length}` };
    }
    case "add_tag": {
      const tag = step.tag.trim().toLowerCase();
      if (!tag) return { skipped: true };
      if (person.tags.includes(tag)) return { skipped: true, detail: "Already tagged" };
      await tx.update(people).set({ tags: [...person.tags, tag] }).where(eq(people.id, person.id));
      return { detail: `Tagged “${tag}”` };
    }
    case "enrol_pathway": {
      const [pw] = await tx
        .select({ id: discipleshipPathways.id, name: discipleshipPathways.name })
        .from(discipleshipPathways)
        .where(and(eq(discipleshipPathways.id, step.pathwayId), eq(discipleshipPathways.organizationId, ctx.orgId)));
      if (!pw) throw new Error("That pathway no longer exists");
      const [existing] = await tx
        .select({ id: discipleshipParticipants.id })
        .from(discipleshipParticipants)
        .where(and(eq(discipleshipParticipants.pathwayId, pw.id), eq(discipleshipParticipants.personId, person.id)));
      if (existing) return { skipped: true, detail: `Already on ${pw.name}` };
      await tx.insert(discipleshipParticipants).values({ organizationId: ctx.orgId, pathwayId: pw.id, personId: person.id });
      await recordActivity(tx, sys, {
        personId: person.id,
        type: "discipleship.started",
        summary: `Started ${pw.name}`,
        permission: "discipleship.view",
        resourceType: "pathway",
        resourceId: pw.id,
      });
      return { detail: `Enrolled in ${pw.name}` };
    }
  }
}

/* ─────────────────────────── Daily triggers ─────────────────────────── */

/** Daily: birthdays today and discipleship that has stalled. Each fires once per event. */
export async function fireDailyTriggers(ctx: Ctx) {
  return ctx.run(async (tx) => {
    const wanted = await tx
      .selectDistinct({ trigger: automations.trigger })
      .from(automations)
      .where(and(eq(automations.organizationId, ctx.orgId), eq(automations.isEnabled, true), inArray(automations.trigger, ["birthday", "discipleship_stalled"])));
    const triggers = new Set(wanted.map((w) => w.trigger));
    let fired = 0;
    const today = todayIn((await orgTimezone(tx, ctx.orgId)) ?? "Africa/Lagos");
    if (triggers.has("birthday")) {
      const rows = await tx.execute<{ id: string }>(sql`
        select id from people where organization_id = ${ctx.orgId} and deleted_at is null and date_of_birth is not null
          and to_char(date_of_birth, 'MM-DD') = ${today.slice(5)}`);
      for (const r of rows) fired += await fireTrigger(ctx, tx, "birthday", { personId: r.id }, `birthday:${r.id}:${today.slice(0, 4)}`);
    }
    if (triggers.has("discipleship_stalled")) {
      const rows = await tx.execute<{ id: string; person_id: string; since: string }>(sql`
        select dp.id, dp.person_id, to_char(coalesce(dp.last_progress_at, dp.started_at), 'YYYY-MM-DD') as since
        from discipleship_participants dp join organization_settings s on s.organization_id = dp.organization_id
        where dp.organization_id = ${ctx.orgId} and dp.status = 'active'
          and coalesce(dp.last_progress_at, dp.started_at) < now() - make_interval(days => s.discipleship_stall_days)
        limit 500`);
      for (const r of rows) fired += await fireTrigger(ctx, tx, "discipleship_stalled", { personId: r.person_id }, `stalled:${r.id}:${r.since}`);
    }
    return fired;
  });
}
