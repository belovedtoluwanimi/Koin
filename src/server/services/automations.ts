import "server-only";
import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import type { Ctx } from "@/server/authz/context";
import type { Tx } from "@/server/db";
import { AUTOMATION_TRIGGERS, type AutomationTrigger } from "@/lib/automations";
import { SYSTEM_ROLES } from "@/lib/permissions";
import {
  automationRuns,
  automations,
  discipleshipPathways,
  groupMembers,
  groups,
  messageTemplates,
  people,
  type AutomationConditions,
  type AutomationStep,
} from "@/server/db/schema";
import { NotFoundError, ValidationError } from "@/server/errors";
import { audit } from "./audit";
import { assertWithinLimit } from "./limits";

export type VisitorAutomationConfig = {
  id: string | null;
  isEnabled: boolean;
  roleKey: string;
  templateKey: string;
  taskTitle: string;
  taskMethod: "whatsapp" | "call" | "sms" | "email" | "visit" | "in_person";
  dueInHours: number;
  notify: boolean;
};

const DEFAULTS: VisitorAutomationConfig = {
  id: null,
  isEnabled: false,
  roleKey: "followup_leader",
  templateKey: "welcome",
  taskTitle: "Welcome call",
  taskMethod: "call",
  dueInHours: 48,
  notify: true,
};

function fromSteps(id: string, isEnabled: boolean, steps: AutomationStep[]): VisitorAutomationConfig {
  const c: VisitorAutomationConfig = { ...DEFAULTS, id, isEnabled, roleKey: "", templateKey: "", notify: false };
  for (const s of steps) {
    if (s.type === "assign_round_robin") c.roleKey = s.roleKey ?? "followup_leader";
    if (s.type === "send_template") c.templateKey = s.templateKey;
    if (s.type === "create_task") {
      c.taskTitle = s.title;
      c.taskMethod = s.method;
      c.dueInHours = s.dueInHours;
    }
    if (s.type === "notify_assignee") c.notify = true;
  }
  return c;
}

export async function getVisitorAutomation(ctx: Ctx) {
  ctx.require("organization.manage");
  return ctx.run(async (tx) => {
    const [a] = await tx
      .select()
      .from(automations)
      .where(and(eq(automations.organizationId, ctx.orgId), eq(automations.trigger, "visitor_created")))
      .orderBy(asc(automations.createdAt))
      .limit(1);
    const templates = await tx
      .select({ key: messageTemplates.key, name: messageTemplates.name })
      .from(messageTemplates)
      .where(eq(messageTemplates.organizationId, ctx.orgId))
      .orderBy(asc(messageTemplates.name));
    return { config: a ? fromSteps(a.id, a.isEnabled, a.steps) : DEFAULTS, templates };
  });
}

export async function setVisitorAutomationEnabled(ctx: Ctx, isEnabled: boolean) {
  ctx.require("organization.manage");
  await ctx.run(async (tx) => {
    const rows = await tx
      .update(automations)
      .set({ isEnabled })
      .where(and(eq(automations.organizationId, ctx.orgId), eq(automations.trigger, "visitor_created")))
      .returning({ id: automations.id });
    if (rows.length === 0) throw new NotFoundError("There's no new-visitor automation yet.");
    await audit(tx, ctx, { action: "automation.updated", summary: `${isEnabled ? "Enabled" : "Paused"} the new-visitor automation`, resourceType: "automation" });
  });
}

/* ─────────────────────────── The automation studio ─────────────────────────── */

const id = z.uuid();
const ensureId = (v: string) => {
  if (!id.safeParse(v).success) throw new NotFoundError("We couldn't find that automation.");
};

/** Ready-made automations, offered switched off. */
async function starters(tx: Tx, orgId: string) {
  const [pathway] = await tx
    .select({ id: discipleshipPathways.id })
    .from(discipleshipPathways)
    .where(eq(discipleshipPathways.organizationId, orgId))
    .orderBy(asc(discipleshipPathways.createdAt))
    .limit(1);
  const list: { starterKey: string; name: string; trigger: AutomationTrigger; steps: AutomationStep[]; conditions?: AutomationConditions }[] = [
    {
      starterKey: "welcome_visitor",
      name: "Welcome every new visitor",
      trigger: "visitor_created",
      steps: [
        { type: "assign_round_robin", roleKey: "followup_team" },
        { type: "send_template", templateKey: "welcome" },
        { type: "create_task", title: "Welcome call", method: "call", dueInHours: 48 },
        { type: "notify_assignee" },
      ],
    },
    { starterKey: "thank_prayer", name: "Thank people for their prayer request", trigger: "prayer_created", steps: [{ type: "send_template", templateKey: "prayer_received" }] },
    {
      starterKey: "new_convert",
      name: "New believers start Foundations",
      trigger: "faith_decision",
      steps: [
        ...(pathway ? [{ type: "enrol_pathway" as const, pathwayId: pathway.id }] : []),
        { type: "notify_role", roleKey: "pastor", message: "Someone has made a faith decision. Celebrate with them!" },
      ],
    },
    { starterKey: "birthday", name: "Birthday greeting", trigger: "birthday", steps: [{ type: "send_template", templateKey: "birthday" }] },
    {
      starterKey: "absence_leader",
      name: "Tell pastors when someone hasn't been seen",
      trigger: "absence_review_opened",
      steps: [{ type: "notify_role", roleKey: "pastor", message: "They've been given to a leader to check on." }],
    },
  ];
  return list;
}

/** Adds any ready-made automation the church doesn't have yet (switched off). */
async function ensureStarters(tx: Tx, orgId: string) {
  const have = await tx.select({ key: automations.starterKey }).from(automations).where(eq(automations.organizationId, orgId));
  const keys = new Set(have.map((h) => h.key));
  const missing = (await starters(tx, orgId)).filter((s) => !keys.has(s.starterKey));
  if (missing.length) {
    await tx.insert(automations).values(missing.map((m) => ({ organizationId: orgId, isEnabled: false, conditions: m.conditions ?? {}, ...m })));
  }
}

export async function listAutomations(ctx: Ctx) {
  ctx.require("automations.manage");
  return ctx.run(async (tx) => {
    await ensureStarters(tx, ctx.orgId);
    const list = await tx
      .select({
        id: automations.id,
        name: automations.name,
        trigger: automations.trigger,
        isEnabled: automations.isEnabled,
        steps: automations.steps,
        conditions: automations.conditions,
        starterKey: automations.starterKey,
        runs: sql<number>`(select count(*)::int from ${automationRuns} r where r.automation_id = ${automations.id} and r.created_at > now() - interval '30 days')`,
        failed: sql<number>`(select count(*)::int from ${automationRuns} r where r.automation_id = ${automations.id} and r.status = 'failed' and r.created_at > now() - interval '30 days')`,
      })
      .from(automations)
      .where(eq(automations.organizationId, ctx.orgId))
      .orderBy(desc(automations.isEnabled), asc(automations.name));
    return list;
  });
}

/** The choices the editor offers: templates, pathways and roles. */
export async function automationOptions(ctx: Ctx) {
  ctx.require("automations.manage");
  return ctx.run(async (tx) => {
    const templates = await tx
      .select({ key: messageTemplates.key, name: messageTemplates.name })
      .from(messageTemplates)
      .where(eq(messageTemplates.organizationId, ctx.orgId))
      .orderBy(asc(messageTemplates.name));
    const pathways = await tx
      .select({ id: discipleshipPathways.id, name: discipleshipPathways.name })
      .from(discipleshipPathways)
      .where(eq(discipleshipPathways.organizationId, ctx.orgId))
      .orderBy(asc(discipleshipPathways.name));
    const roles = Object.entries(SYSTEM_ROLES)
      .filter(([k]) => k !== "owner")
      .map(([key, r]) => ({ key, name: r.name }));
    return { templates, pathways, roles };
  });
}

export async function getAutomation(ctx: Ctx, automationId: string) {
  ctx.require("automations.manage");
  ensureId(automationId);
  return ctx.run(async (tx) => {
    const [a] = await tx.select().from(automations).where(and(eq(automations.id, automationId), eq(automations.organizationId, ctx.orgId)));
    if (!a) throw new NotFoundError("We couldn't find that automation.");
    const runs = await tx
      .select({
        id: automationRuns.id,
        status: automationRuns.status,
        log: automationRuns.log,
        createdAt: automationRuns.createdAt,
        personId: automationRuns.personId,
        firstName: people.firstName,
        lastName: people.lastName,
      })
      .from(automationRuns)
      .leftJoin(people, eq(people.id, automationRuns.personId))
      .where(eq(automationRuns.automationId, a.id))
      .orderBy(desc(automationRuns.createdAt))
      .limit(100);
    return { automation: a, runs };
  });
}

const conditionsInput = z.object({
  statuses: z.array(z.enum(["visitor", "regular", "member", "inactive"])).max(4).optional(),
  tag: z.string().trim().toLowerCase().max(40).optional(),
  groupKind: z.enum(["house_fellowship", "sunday_school", "small_group", "none"]).optional(),
  ageMin: z.number().int().min(0).max(120).optional(),
  ageMax: z.number().int().min(0).max(120).optional(),
});
const stepInput = z.discriminatedUnion("type", [
  z.object({ type: z.literal("assign_round_robin"), roleKey: z.string().trim().min(1, "Choose a role").max(40) }),
  z.object({ type: z.literal("send_template"), templateKey: z.string().trim().min(1, "Choose a template").max(80), delayHours: z.number().int().min(0).max(720).optional() }),
  z.object({
    type: z.literal("create_task"),
    title: z.string().trim().min(2, "Give the task a title").max(120),
    method: z.enum(["whatsapp", "call", "sms", "email", "visit", "in_person"]),
    dueInHours: z.number().int().min(1, "Due time must be at least 1 hour").max(720, "Keep it within 30 days"),
  }),
  z.object({ type: z.literal("notify_assignee"), message: z.string().trim().max(300).optional() }),
  z.object({ type: z.literal("notify_role"), roleKey: z.string().trim().min(1, "Choose a role").max(40), message: z.string().trim().max(300).optional() }),
  z.object({ type: z.literal("add_tag"), tag: z.string().trim().toLowerCase().min(1, "Write the tag").max(40) }),
  z.object({ type: z.literal("enrol_pathway"), pathwayId: z.uuid("Choose a pathway") }),
]);
export const automationInput = z.object({
  name: z.string().trim().min(3, "Name the automation").max(80),
  trigger: z.enum(AUTOMATION_TRIGGERS.map((t) => t.key) as [AutomationTrigger, ...AutomationTrigger[]]),
  conditions: conditionsInput.default({}),
  steps: z.array(stepInput).min(1, "Add at least one step").max(10),
});

/** Creates or updates an automation. New ones start switched off. */
export async function saveAutomation(ctx: Ctx, automationId: string | null, raw: z.input<typeof automationInput>) {
  ctx.require("automations.manage");
  const v = automationInput.parse(raw);
  if (v.conditions.ageMin != null && v.conditions.ageMax != null && v.conditions.ageMin > v.conditions.ageMax) {
    throw new ValidationError("The youngest age can't be more than the oldest.");
  }
  const conditions = Object.fromEntries(Object.entries(v.conditions).filter(([, x]) => x !== undefined && x !== "" && !(Array.isArray(x) && x.length === 0)));
  return ctx.run(async (tx) => {
    const templates = new Set((await tx.select({ key: messageTemplates.key }).from(messageTemplates).where(eq(messageTemplates.organizationId, ctx.orgId))).map((t) => t.key));
    for (const s of v.steps) {
      if (s.type === "send_template" && !templates.has(s.templateKey)) throw new ValidationError("That message template no longer exists.");
      if ((s.type === "assign_round_robin" || s.type === "notify_role") && !(s.roleKey in SYSTEM_ROLES)) throw new ValidationError("Choose a role.");
      if (s.type === "enrol_pathway") {
        const [pw] = await tx.select({ id: discipleshipPathways.id }).from(discipleshipPathways).where(and(eq(discipleshipPathways.id, s.pathwayId), eq(discipleshipPathways.organizationId, ctx.orgId)));
        if (!pw) throw new ValidationError("That pathway no longer exists.");
      }
    }
    const values = { name: v.name, trigger: v.trigger, conditions, steps: v.steps as AutomationStep[] };
    let savedId = automationId;
    if (automationId) {
      ensureId(automationId);
      const rows = await tx.update(automations).set(values).where(and(eq(automations.id, automationId), eq(automations.organizationId, ctx.orgId))).returning({ id: automations.id });
      if (!rows.length) throw new NotFoundError("We couldn't find that automation.");
    } else {
      const [row] = await tx.insert(automations).values({ organizationId: ctx.orgId, isEnabled: false, ...values }).returning({ id: automations.id });
      savedId = row!.id;
    }
    await audit(tx, ctx, { action: "automation.updated", summary: `Saved the automation “${v.name}”`, resourceType: "automation", resourceId: savedId!, metadata: { steps: v.steps.map((s) => s.type) } });
    return savedId!;
  });
}

/** Switches an automation on or off. Switched-on automations count towards the plan. */
export async function setAutomationEnabled(ctx: Ctx, automationId: string, isEnabled: boolean) {
  ctx.require("automations.manage");
  ensureId(automationId);
  await ctx.run(async (tx) => {
    const [a] = await tx.select().from(automations).where(and(eq(automations.id, automationId), eq(automations.organizationId, ctx.orgId)));
    if (!a) throw new NotFoundError("We couldn't find that automation.");
    if (a.isEnabled === isEnabled) return;
    if (isEnabled) {
      if (a.steps.length === 0) throw new ValidationError("Add at least one step before switching it on.");
      await assertWithinLimit(tx, ctx.orgId, "automations");
    }
    await tx.update(automations).set({ isEnabled }).where(eq(automations.id, a.id));
    await audit(tx, ctx, { action: "automation.updated", summary: `${isEnabled ? "Switched on" : "Switched off"} “${a.name}”`, resourceType: "automation", resourceId: a.id });
  });
}

export async function deleteAutomation(ctx: Ctx, automationId: string) {
  ctx.require("automations.manage");
  ensureId(automationId);
  await ctx.run(async (tx) => {
    const [a] = await tx.delete(automations).where(and(eq(automations.id, automationId), eq(automations.organizationId, ctx.orgId))).returning();
    if (!a) throw new NotFoundError("We couldn't find that automation.");
    await audit(tx, ctx, { action: "automation.deleted", summary: `Deleted the automation “${a.name}”`, resourceType: "automation", resourceId: a.id });
  });
}

/**
 * Test mode: how many people match these conditions today, with a few names.
 * Nothing runs.
 */
export async function previewConditions(ctx: Ctx, raw: unknown) {
  ctx.require("automations.manage");
  const c = conditionsInput.parse(raw ?? {});
  return ctx.run(async (tx) => {
    const kindFilter =
      c.groupKind === "none"
        ? sql`not exists (select 1 from ${groupMembers} gm where gm.person_id = ${people.id})`
        : c.groupKind
          ? sql`exists (select 1 from ${groupMembers} gm join ${groups} g on g.id = gm.group_id where gm.person_id = ${people.id} and g.kind = ${c.groupKind})`
          : undefined;
    const age = sql`extract(year from age(current_date, ${people.dateOfBirth}))`;
    const where = and(
      eq(people.organizationId, ctx.orgId),
      isNull(people.deletedAt),
      c.statuses?.length ? inArray(people.status, c.statuses) : undefined,
      c.tag ? sql`${c.tag} = any(${people.tags})` : undefined,
      kindFilter,
      c.ageMin != null || c.ageMax != null ? sql`${people.dateOfBirth} is not null and extract(year from ${people.dateOfBirth}) > 1000` : undefined,
      c.ageMin != null ? sql`${age} >= ${c.ageMin}` : undefined,
      c.ageMax != null ? sql`${age} <= ${c.ageMax}` : undefined,
    );
    const [n] = await tx.select({ n: sql<number>`count(*)::int` }).from(people).where(where);
    const sample = await tx.select({ id: people.id, firstName: people.firstName, lastName: people.lastName }).from(people).where(where).orderBy(asc(people.firstName)).limit(8);
    return { count: n?.n ?? 0, sample };
  });
}

/** The most recent runs across all automations. */
export async function recentRuns(ctx: Ctx, limit = 100) {
  ctx.require("automations.manage");
  return ctx.run((tx) =>
    tx
      .select({
        id: automationRuns.id,
        automationId: automationRuns.automationId,
        automationName: automations.name,
        trigger: automationRuns.trigger,
        status: automationRuns.status,
        log: automationRuns.log,
        createdAt: automationRuns.createdAt,
        personId: automationRuns.personId,
        firstName: people.firstName,
        lastName: people.lastName,
      })
      .from(automationRuns)
      .innerJoin(automations, eq(automations.id, automationRuns.automationId))
      .leftJoin(people, eq(people.id, automationRuns.personId))
      .where(eq(automationRuns.organizationId, ctx.orgId))
      .orderBy(desc(automationRuns.createdAt))
      .limit(Math.min(limit, 100)),
  );
}
