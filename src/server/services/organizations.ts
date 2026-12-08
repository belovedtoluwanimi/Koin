import "server-only";
import { and, eq, like } from "drizzle-orm";
import { DEFAULT_FOLLOW_UP_STAGES, DEFAULT_FUNDS, DEFAULT_MINISTRIES, DEFAULT_PATHWAY, DEFAULT_TEMPLATES } from "@/lib/constants";
import { SYSTEM_ROLES, type SystemRoleKey } from "@/lib/permissions";
import type { Ctx } from "@/server/authz/context";
import { runAsSystem, type Tx } from "@/server/db";
import {
  automations,
  discipleshipPathways,
  discipleshipSteps,
  followUpStages,
  funds,
  messageTemplates,
  organizationMemberships,
  organizationSettings,
  organizations,
  rolePermissions,
  roles,
  services,
  subscriptions,
} from "@/server/db/schema";
import { ValidationError } from "@/server/errors";
import { audit } from "./audit";

export function slugify(input: string): string {
  return (
    input
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48) || "church"
  );
}

const RESERVED = new Set(["app", "api", "admin", "login", "signup", "www", "koin", "c", "w", "onboarding", "invite", "new", "demo"]);

async function uniqueSlug(tx: Tx, base: string): Promise<string> {
  const root = RESERVED.has(base) ? `${base}-church` : base;
  const taken = new Set(
    (await tx.select({ slug: organizations.slug }).from(organizations).where(like(organizations.slug, `${root}%`))).map(
      (r) => r.slug,
    ),
  );
  if (!taken.has(root)) return root;
  for (let i = 2; i < 1000; i++) if (!taken.has(`${root}-${i}`)) return `${root}-${i}`;
  return `${root}-${Date.now().toString(36)}`;
}

/** Creates the built-in roles for a church and returns their ids by key. */
async function createSystemRoles(tx: Tx, orgId: string) {
  const ids = {} as Record<SystemRoleKey, string>;
  for (const [key, def] of Object.entries(SYSTEM_ROLES) as [SystemRoleKey, (typeof SYSTEM_ROLES)[SystemRoleKey]][]) {
    const [role] = await tx
      .insert(roles)
      .values({ organizationId: orgId, name: def.name, description: def.description, systemKey: key, isOwner: key === "owner" })
      .returning({ id: roles.id });
    ids[key] = role!.id;
    if (key !== "owner") {
      await tx
        .insert(rolePermissions)
        .values(def.permissions.map((permissionKey) => ({ organizationId: orgId, roleId: role!.id, permissionKey })));
    }
  }
  return ids;
}

/**
 * Creates a church workspace with everything it needs to be useful on day one:
 * roles, the creator as Owner, journey stages, message templates, a default
 * visitor automation and a Free subscription. One transaction — all or nothing.
 */
export async function createOrganization(
  userId: string,
  input: { name: string; withPathway?: boolean },
): Promise<{ id: string; slug: string; roleIds: Record<SystemRoleKey, string> }> {
  const name = input.name.trim();
  if (name.length < 2) throw new ValidationError("Please enter your church's name.");
  return runAsSystem(async (tx) => {
    const slug = await uniqueSlug(tx, slugify(name));
    const [org] = await tx
      .insert(organizations)
      .values({ name, slug, primaryAdminId: userId, onboardingStep: 1 })
      .returning({ id: organizations.id, slug: organizations.slug });
    const orgId = org!.id;
    await tx.insert(organizationSettings).values({
      organizationId: orgId,
      ministries: [],
      notificationDefaults: {
        "followup.assigned": { inApp: true, email: true, whatsapp: false },
        "followup.overdue": { inApp: true, email: true, whatsapp: false },
        "care.assigned": { inApp: true, email: true, whatsapp: false },
        "care.escalated": { inApp: true, email: true, whatsapp: false },
        "prayer.assigned": { inApp: true, email: false, whatsapp: false },
      },
    });
    await tx.insert(subscriptions).values({ organizationId: orgId, planCode: "free", status: "active" });

    const roleIds = await createSystemRoles(tx, orgId);
    await tx.insert(organizationMemberships).values({
      organizationId: orgId,
      userId,
      roleId: roleIds.owner,
      title: "Administrator",
    });
    await tx
      .insert(followUpStages)
      .values(DEFAULT_FOLLOW_UP_STAGES.map((s, i) => ({ organizationId: orgId, name: s.name, position: i, isFinal: s.isFinal, milestone: s.milestone ?? null })));
    await tx.insert(messageTemplates).values(
      DEFAULT_TEMPLATES.map((t) => ({ organizationId: orgId, key: t.key, name: t.name, category: t.category, body: t.body })),
    );
    await tx.insert(automations).values({
      organizationId: orgId,
      name: "Welcome every new visitor",
      starterKey: "welcome_visitor",
      trigger: "visitor_created",
      steps: [
        { type: "assign_round_robin", roleKey: "followup_leader" },
        { type: "send_template", templateKey: "welcome" },
        { type: "create_task", title: "Welcome call", method: "call", dueInHours: 48 },
        { type: "notify_assignee" },
      ],
    });
    if (input.withPathway) await createDefaultPathway(tx, orgId);
    await tx.insert(services).values({ organizationId: orgId, name: "Sunday Service", weekday: 0, time: "09:00" });
    await tx.insert(funds).values(DEFAULT_FUNDS.map((f, i) => ({ organizationId: orgId, name: f, position: i })));
    await audit(tx, { orgId, userId }, { action: "organization.created", summary: `Created ${name}`, resourceType: "organization", resourceId: orgId });
    return { id: orgId, slug: org!.slug, roleIds };
  });
}

export async function createDefaultPathway(tx: Tx, orgId: string) {
  const [p] = await tx
    .insert(discipleshipPathways)
    .values({ organizationId: orgId, name: DEFAULT_PATHWAY.name, description: DEFAULT_PATHWAY.description })
    .returning({ id: discipleshipPathways.id });
  await tx.insert(discipleshipSteps).values(
    DEFAULT_PATHWAY.steps.map((title, i) => ({ organizationId: orgId, pathwayId: p!.id, position: i, title: `Week ${i + 1}: ${title}` })),
  );
  return p!.id;
}

export async function getOrganizationProfile(ctx: Ctx) {
  return ctx.run(async (tx) => {
    const [org] = await tx.select().from(organizations).where(eq(organizations.id, ctx.orgId)).limit(1);
    const [settings] = await tx
      .select()
      .from(organizationSettings)
      .where(eq(organizationSettings.organizationId, ctx.orgId))
      .limit(1);
    return { org: org!, settings: settings! };
  });
}

export type OrgProfileInput = Partial<{
  name: string;
  description: string | null;
  address: string | null;
  city: string | null;
  country: string | null;
  timezone: string;
  phone: string | null;
  email: string | null;
  website: string | null;
  size: string | null;
  churchType: string | null;
  socialLinks: Record<string, string>;
  logoFileId: string | null;
}>;

export async function updateOrganizationProfile(ctx: Ctx, input: OrgProfileInput) {
  ctx.require("organization.manage");
  await ctx.run(async (tx) => {
    await tx.update(organizations).set(input).where(eq(organizations.id, ctx.orgId));
    await audit(tx, ctx, {
      action: "organization.updated",
      summary: `Updated church profile (${Object.keys(input).join(", ")})`,
      resourceType: "organization",
      resourceId: ctx.orgId,
    });
  });
}

export async function updateOrganizationSettings(
  ctx: Ctx,
  input: Partial<{
    ministries: string[];
    followUpDueHours: number;
    escalateAfterHours: number;
    absenceThresholdWeeks: number;
    discipleshipStallDays: number;
    publicFormsEnabled: boolean;
    memberAppEnabled: boolean;
  }>,
) {
  ctx.require("organization.manage");
  await ctx.run(async (tx) => {
    await tx.update(organizationSettings).set(input).where(eq(organizationSettings.organizationId, ctx.orgId));
    await audit(tx, ctx, {
      action: "settings.updated",
      summary: `Updated church settings (${Object.keys(input).join(", ")})`,
      resourceType: "organization",
      resourceId: ctx.orgId,
    });
  });
}

export async function setOnboardingStep(ctx: Ctx, step: number, complete = false) {
  ctx.require("organization.manage");
  await ctx.run((tx) =>
    tx
      .update(organizations)
      .set({ onboardingStep: step, ...(complete ? { onboardingCompletedAt: new Date() } : {}) })
      .where(eq(organizations.id, ctx.orgId)),
  );
}

export { DEFAULT_MINISTRIES };

/** Used by public pages: resolves a church by slug (never by client-supplied id). */
export async function findPublicOrganization(slug: string) {
  if (!/^[a-z0-9-]{2,64}$/.test(slug)) return null;
  return runAsSystem(async (tx) => {
    const [org] = await tx
      .select({
        id: organizations.id,
        name: organizations.name,
        slug: organizations.slug,
        logoFileId: organizations.logoFileId,
        description: organizations.description,
        city: organizations.city,
        timezone: organizations.timezone,
        deletedAt: organizations.deletedAt,
        closing: organizations.deletionScheduledFor,
        formsEnabled: organizationSettings.publicFormsEnabled,
        memberApp: organizationSettings.memberAppEnabled,
        isDemo: organizations.isDemo,
      })
      .from(organizations)
      .innerJoin(organizationSettings, eq(organizationSettings.organizationId, organizations.id))
      .where(and(eq(organizations.slug, slug)))
      .limit(1);
    // A church closed for deletion has no public pages.
    if (!org || org.deletedAt || org.closing) return null;
    return org;
  });
}
