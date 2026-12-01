import "server-only";
import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import type { Ctx } from "@/server/authz/context";
import { automations, messageTemplates, type AutomationStep } from "@/server/db/schema";
import { NotFoundError } from "@/server/errors";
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

const input = z.object({
  isEnabled: z.boolean(),
  roleKey: z.string().trim().max(40),
  templateKey: z.string().trim().max(80),
  taskTitle: z.string().trim().max(120),
  taskMethod: z.enum(["whatsapp", "call", "sms", "email", "visit", "in_person"]),
  dueInHours: z.coerce.number().int().min(1, "Due time must be at least 1 hour").max(720, "Keep it within 30 days"),
  notify: z.boolean(),
});

/** Rebuilds the "new visitor" automation from a simple form. Empty fields drop that step. */
export async function saveVisitorAutomation(ctx: Ctx, raw: z.input<typeof input>) {
  ctx.require("organization.manage");
  const v = input.parse(raw);
  const steps: AutomationStep[] = [];
  if (v.roleKey) steps.push({ type: "assign_round_robin", roleKey: v.roleKey });
  if (v.templateKey) steps.push({ type: "send_template", templateKey: v.templateKey });
  if (v.taskTitle) steps.push({ type: "create_task", title: v.taskTitle, method: v.taskMethod, dueInHours: v.dueInHours });
  if (v.notify) steps.push({ type: "notify_assignee" });
  await ctx.run(async (tx) => {
    const [a] = await tx
      .select({ id: automations.id })
      .from(automations)
      .where(and(eq(automations.organizationId, ctx.orgId), eq(automations.trigger, "visitor_created")))
      .orderBy(asc(automations.createdAt))
      .limit(1);
    if (a) {
      await tx.update(automations).set({ isEnabled: v.isEnabled, steps }).where(eq(automations.id, a.id));
    } else {
      await assertWithinLimit(tx, ctx.orgId, "automations");
      await tx.insert(automations).values({ organizationId: ctx.orgId, name: "Welcome every new visitor", trigger: "visitor_created", isEnabled: v.isEnabled, steps });
    }
    await audit(tx, ctx, {
      action: "automation.updated",
      summary: `${v.isEnabled ? "Enabled" : "Disabled"} and updated the new-visitor automation`,
      resourceType: "automation",
      metadata: { steps: steps.map((s) => s.type) },
    });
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
