import "server-only";
import { and, asc, count, desc, eq, gt, inArray, isNull, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { ALL_PERMISSIONS, isPermissionKey, permissionLabel, type PermissionKey } from "@/lib/permissions";
import { PLANS } from "@/lib/plans";
import type { OrgContext } from "@/server/authz/context";
import { randomToken, sha256 } from "@/server/auth/crypto";
import { runAsSystem, type Tx } from "@/server/db";
import { q } from "@/server/db/sql";
import {
  integrations,
  invitations,
  organizationMemberships,
  organizations,
  rolePermissions,
  roles,
  subscriptionPlans,
  subscriptions,
  users,
} from "@/server/db/schema";
import { appUrl, sendEmail } from "@/server/email";
import { decryptJson, encryptJson } from "@/server/encryption";
import { ForbiddenError, NotFoundError, ValidationError } from "@/server/errors";
import type { WhatsAppConfig } from "@/server/integrations/types";
import { WhatsAppCloudProvider } from "@/server/integrations/whatsapp";
import { toWhatsAppNumber } from "@/lib/phone";
import { audit } from "./audit";
import { assertWithinLimit, getPlan, usage } from "./limits";

const idOk = (id: string) => z.uuid().safeParse(id).success;

/* ─────────────────────────── Escalation guards ─────────────────────────── */

/** A non-owner can never hand out permissions they don't hold themselves. */
function assertCanGrant(ctx: OrgContext, perms: Iterable<string>) {
  if (ctx.membership.isOwner) return;
  const missing = [...perms].filter((p) => !ctx.permissions.has(p as PermissionKey));
  if (missing.length) {
    throw new ForbiddenError(`You can't grant permissions you don't have yourself (${missing.map(permissionLabel).join(", ")}).`);
  }
}

async function rolePerms(tx: Tx, roleId: string) {
  return (await tx.select({ k: rolePermissions.permissionKey }).from(rolePermissions).where(eq(rolePermissions.roleId, roleId))).map((r) => r.k);
}

async function loadRole(tx: Tx, orgId: string, roleId: string) {
  if (!idOk(roleId)) throw new NotFoundError("We couldn't find that role.");
  const [r] = await tx.select().from(roles).where(and(eq(roles.id, roleId), eq(roles.organizationId, orgId))).limit(1);
  if (!r) throw new NotFoundError("We couldn't find that role.");
  return r;
}

async function assertCanAssignRole(tx: Tx, ctx: OrgContext, roleId: string) {
  const role = await loadRole(tx, ctx.orgId, roleId);
  if (role.isOwner) {
    if (!ctx.membership.isOwner) throw new ForbiddenError("Only an owner can make someone an owner.");
    return role;
  }
  assertCanGrant(ctx, await rolePerms(tx, role.id));
  return role;
}

/* ─────────────────────────── Team ─────────────────────────── */

export async function listTeam(ctx: OrgContext) {
  ctx.require("users.manage");
  return ctx.run(async (tx) => {
    const members = await tx
      .select({
        membershipId: organizationMemberships.id,
        userId: users.id,
        name: users.name,
        email: users.email,
        status: organizationMemberships.status,
        title: organizationMemberships.title,
        roleId: roles.id,
        roleName: roles.name,
        isOwner: roles.isOwner,
        granted: organizationMemberships.grantedPermissions,
        revoked: organizationMemberships.revokedPermissions,
        joinedAt: organizationMemberships.joinedAt,
        lastActiveAt: organizationMemberships.lastActiveAt,
      })
      .from(organizationMemberships)
      .innerJoin(users, eq(users.id, organizationMemberships.userId))
      .innerJoin(roles, eq(roles.id, organizationMemberships.roleId))
      .where(and(eq(organizationMemberships.organizationId, ctx.orgId), ne(organizationMemberships.status, "removed")))
      .orderBy(desc(roles.isOwner), asc(users.name));
    const pending = await tx
      .select({ id: invitations.id, email: invitations.email, roleName: roles.name, expiresAt: invitations.expiresAt, createdAt: invitations.createdAt })
      .from(invitations)
      .innerJoin(roles, eq(roles.id, invitations.roleId))
      .where(
        and(
          eq(invitations.organizationId, ctx.orgId),
          isNull(invitations.acceptedAt),
          isNull(invitations.revokedAt),
          gt(invitations.expiresAt, new Date()),
        ),
      )
      .orderBy(desc(invitations.createdAt));
    return { members, pending };
  });
}

export async function inviteMember(ctx: OrgContext, input: { email: string; roleId: string }) {
  ctx.require("users.manage");
  const email = z.email("Enter a valid email address").parse(input.email.trim().toLowerCase());
  const token = randomToken();
  const { roleName } = await ctx.run(async (tx) => {
    const role = await assertCanAssignRole(tx, ctx, input.roleId);
    await assertWithinLimit(tx, ctx.orgId, "teamUsers");
    const [existing] = await tx
      .select({ id: organizationMemberships.id })
      .from(organizationMemberships)
      .innerJoin(users, eq(users.id, organizationMemberships.userId))
      .where(and(eq(organizationMemberships.organizationId, ctx.orgId), eq(users.email, email), eq(organizationMemberships.status, "active")));
    if (existing) throw new ValidationError(`${email} is already on your team.`);
    await tx
      .update(invitations)
      .set({ revokedAt: new Date() })
      .where(and(eq(invitations.organizationId, ctx.orgId), eq(invitations.email, email), isNull(invitations.acceptedAt), isNull(invitations.revokedAt)));
    await tx.insert(invitations).values({
      organizationId: ctx.orgId,
      email,
      roleId: role.id,
      tokenHash: sha256(token),
      invitedById: ctx.userId,
      expiresAt: new Date(Date.now() + 7 * 86400_000),
    });
    await audit(tx, ctx, { action: "user.invited", summary: `Invited ${email} as ${role.name}`, resourceType: "invitation", metadata: { email, role: role.name } });
    return { roleName: role.name };
  });
  const link = appUrl(`/invite/${token}`);
  const sent = await sendEmail({
    to: email,
    subject: `${ctx.user.name} invited you to ${ctx.org.name} on KOIN`,
    text: `${ctx.user.name} invited you to join ${ctx.org.name} on KOIN as ${roleName}.\n\nAccept your invitation: ${link}\n\nThis link expires in 7 days.`,
  });
  return { link, emailed: sent.delivered };
}

export async function revokeInvitation(ctx: OrgContext, id: string) {
  ctx.require("users.manage");
  if (!idOk(id)) throw new NotFoundError();
  await ctx.run(async (tx) => {
    const [inv] = await tx
      .update(invitations)
      .set({ revokedAt: new Date() })
      .where(and(eq(invitations.id, id), eq(invitations.organizationId, ctx.orgId)))
      .returning({ email: invitations.email });
    if (!inv) throw new NotFoundError();
    await audit(tx, ctx, { action: "user.invitation_revoked", summary: `Revoked invitation for ${inv.email}`, resourceType: "invitation" });
  });
}

/** Looks up an invitation by raw token for the accept page (no tenant context yet). */
export async function findInvitation(token: string) {
  if (!token || token.length > 100) return null;
  return runAsSystem(async (tx) => {
    const [inv] = await tx
      .select({
        id: invitations.id,
        email: invitations.email,
        orgId: organizations.id,
        orgName: organizations.name,
        orgSlug: organizations.slug,
        roleId: invitations.roleId,
        roleName: roles.name,
        expiresAt: invitations.expiresAt,
        acceptedAt: invitations.acceptedAt,
        revokedAt: invitations.revokedAt,
      })
      .from(invitations)
      .innerJoin(organizations, eq(organizations.id, invitations.organizationId))
      .innerJoin(roles, eq(roles.id, invitations.roleId))
      .where(eq(invitations.tokenHash, sha256(token)))
      .limit(1);
    if (!inv || inv.acceptedAt || inv.revokedAt || inv.expiresAt < new Date()) return null;
    return inv;
  });
}

/** Accepts an invitation for the signed-in user. The user's email must match the invitation. */
export async function acceptInvitation(user: { id: string; email: string }, token: string) {
  const inv = await findInvitation(token);
  if (!inv) throw new NotFoundError("This invitation is no longer valid. Ask your church administrator for a new one.");
  if (inv.email.toLowerCase() !== user.email.toLowerCase()) {
    throw new ForbiddenError(`This invitation was sent to ${inv.email}. Sign in with that email address to accept it.`);
  }
  return runAsSystem(async (tx) => {
    const [claimed] = await tx
      .update(invitations)
      .set({ acceptedAt: new Date() })
      .where(and(eq(invitations.id, inv.id), isNull(invitations.acceptedAt), isNull(invitations.revokedAt)))
      .returning({ id: invitations.id });
    if (!claimed) throw new NotFoundError("This invitation has already been used.");
    // The invitation link was sent to this address, so following it confirms the email.
    await tx
      .update(users)
      .set({ emailVerifiedAt: new Date() })
      .where(and(eq(users.id, user.id), isNull(users.emailVerifiedAt)));
    await tx
      .insert(organizationMemberships)
      .values({ organizationId: inv.orgId, userId: user.id, roleId: inv.roleId })
      .onConflictDoUpdate({
        target: [organizationMemberships.organizationId, organizationMemberships.userId],
        set: { roleId: inv.roleId, status: "active", grantedPermissions: [], revokedPermissions: [], joinedAt: new Date() },
      });
    await audit(tx, { orgId: inv.orgId, userId: user.id }, { action: "user.joined", summary: `${user.email} joined as ${inv.roleName}`, resourceType: "membership" });
    return { slug: inv.orgSlug };
  });
}

async function loadMember(tx: Tx, ctx: OrgContext, membershipId: string) {
  if (!idOk(membershipId)) throw new NotFoundError("We couldn't find that team member.");
  const [m] = await tx
    .select({
      id: organizationMemberships.id,
      userId: organizationMemberships.userId,
      roleId: organizationMemberships.roleId,
      status: organizationMemberships.status,
      granted: organizationMemberships.grantedPermissions,
      revoked: organizationMemberships.revokedPermissions,
      isOwner: roles.isOwner,
      roleName: roles.name,
      name: users.name,
    })
    .from(organizationMemberships)
    .innerJoin(roles, eq(roles.id, organizationMemberships.roleId))
    .innerJoin(users, eq(users.id, organizationMemberships.userId))
    .where(and(eq(organizationMemberships.id, membershipId), eq(organizationMemberships.organizationId, ctx.orgId)))
    .limit(1);
  if (!m) throw new NotFoundError("We couldn't find that team member.");
  return m;
}

async function ownerCount(tx: Tx, orgId: string) {
  const [r] = await tx
    .select({ n: count() })
    .from(organizationMemberships)
    .innerJoin(roles, eq(roles.id, organizationMemberships.roleId))
    .where(and(eq(organizationMemberships.organizationId, orgId), eq(roles.isOwner, true), eq(organizationMemberships.status, "active")));
  return r?.n ?? 0;
}

function assertCanManageMember(ctx: OrgContext, m: { userId: string; isOwner: boolean }) {
  if (m.userId === ctx.userId) throw new ForbiddenError("You can't change your own access. Ask another administrator.");
  if (m.isOwner && !ctx.membership.isOwner) throw new ForbiddenError("Only an owner can change another owner's access.");
}

export async function changeMemberRole(ctx: OrgContext, membershipId: string, roleId: string) {
  ctx.require("roles.manage");
  await ctx.run(async (tx) => {
    const m = await loadMember(tx, ctx, membershipId);
    assertCanManageMember(ctx, m);
    const role = await assertCanAssignRole(tx, ctx, roleId);
    if (m.isOwner && !role.isOwner && (await ownerCount(tx, ctx.orgId)) <= 1) {
      throw new ValidationError("Every church needs at least one owner.");
    }
    await tx.update(organizationMemberships).set({ roleId: role.id }).where(eq(organizationMemberships.id, m.id));
    await audit(tx, ctx, {
      action: "user.role_changed",
      summary: `Changed ${m.name}'s role from ${m.roleName} to ${role.name}`,
      resourceType: "membership",
      resourceId: m.id,
      metadata: { from: m.roleName, to: role.name },
    });
  });
}

export async function setMemberOverrides(ctx: OrgContext, membershipId: string, granted: string[], revoked: string[]) {
  ctx.require("permissions.manage");
  const g = [...new Set(granted)].filter(isPermissionKey);
  const r = [...new Set(revoked)].filter(isPermissionKey);
  await ctx.run(async (tx) => {
    const m = await loadMember(tx, ctx, membershipId);
    assertCanManageMember(ctx, m);
    if (m.isOwner) throw new ValidationError("Owners always have full access; overrides don't apply.");
    assertCanGrant(ctx, g.filter((p) => !m.granted.includes(p)));
    await tx
      .update(organizationMemberships)
      .set({ grantedPermissions: g, revokedPermissions: r })
      .where(eq(organizationMemberships.id, m.id));
    await audit(tx, ctx, {
      action: "user.permissions_changed",
      summary: `Updated ${m.name}'s individual permissions`,
      resourceType: "membership",
      resourceId: m.id,
      metadata: { granted: g, revoked: r },
    });
  });
}

export async function setMemberStatus(ctx: OrgContext, membershipId: string, status: "active" | "suspended" | "removed") {
  ctx.require("users.manage");
  await ctx.run(async (tx) => {
    const m = await loadMember(tx, ctx, membershipId);
    assertCanManageMember(ctx, m);
    if (m.isOwner && status !== "active" && (await ownerCount(tx, ctx.orgId)) <= 1) {
      throw new ValidationError("Every church needs at least one owner.");
    }
    if (status === "active") await assertWithinLimit(tx, ctx.orgId, "teamUsers", m.status === "removed" ? 1 : 0);
    await tx.update(organizationMemberships).set({ status }).where(eq(organizationMemberships.id, m.id));
    await audit(tx, ctx, {
      action: status === "removed" ? "user.removed" : status === "suspended" ? "user.suspended" : "user.reactivated",
      summary: `${status === "removed" ? "Removed" : status === "suspended" ? "Suspended" : "Reactivated"} ${m.name}`,
      resourceType: "membership",
      resourceId: m.id,
    });
  });
}

/* ─────────────────────────── Roles ─────────────────────────── */

export async function listRoles(ctx: OrgContext) {
  if (!ctx.can("roles.manage") && !ctx.can("users.manage")) ctx.require("roles.manage");
  return ctx.run(async (tx) => {
    const rs = await tx
      .select({
        id: roles.id,
        name: roles.name,
        description: roles.description,
        systemKey: roles.systemKey,
        isOwner: roles.isOwner,
        members: sql<number>`(select count(*)::int from ${organizationMemberships} m where m.role_id = ${q(roles.id)} and m.status = 'active')`,
      })
      .from(roles)
      .where(eq(roles.organizationId, ctx.orgId))
      .orderBy(desc(roles.isOwner), sql`${roles.systemKey} is null`, asc(roles.name));
    const perms = await tx
      .select({ roleId: rolePermissions.roleId, key: rolePermissions.permissionKey })
      .from(rolePermissions)
      .where(eq(rolePermissions.organizationId, ctx.orgId));
    return rs.map((r) => ({ ...r, permissions: r.isOwner ? ALL_PERMISSIONS : perms.filter((p) => p.roleId === r.id).map((p) => p.key) }));
  });
}

const roleInput = z.object({
  name: z.string().trim().min(2, "Name the role").max(60),
  description: z.string().trim().max(200).nullish(),
  permissions: z.array(z.string()).max(100),
});

export async function saveRole(ctx: OrgContext, id: string | null, raw: z.input<typeof roleInput>) {
  ctx.require("roles.manage");
  const input = roleInput.parse(raw);
  const perms = [...new Set(input.permissions)].filter(isPermissionKey);
  return ctx.run(async (tx) => {
    let roleId = id;
    let before: string[] = [];
    if (roleId) {
      const role = await loadRole(tx, ctx.orgId, roleId);
      if (role.isOwner) throw new ForbiddenError("The Owner role always has full access and can't be edited.");
      before = await rolePerms(tx, role.id);
      assertCanGrant(ctx, perms.filter((p) => !before.includes(p)));
      await tx.update(roles).set({ name: input.name, description: input.description }).where(eq(roles.id, role.id));
      await tx.delete(rolePermissions).where(eq(rolePermissions.roleId, role.id));
    } else {
      assertCanGrant(ctx, perms);
      const [dupe] = await tx.select({ id: roles.id }).from(roles).where(and(eq(roles.organizationId, ctx.orgId), eq(roles.name, input.name)));
      if (dupe) throw new ValidationError("A role with that name already exists.");
      const [r] = await tx
        .insert(roles)
        .values({ organizationId: ctx.orgId, name: input.name, description: input.description })
        .returning({ id: roles.id });
      roleId = r!.id;
    }
    if (perms.length) {
      await tx.insert(rolePermissions).values(perms.map((permissionKey) => ({ organizationId: ctx.orgId, roleId: roleId!, permissionKey })));
    }
    const added = perms.filter((p) => !before.includes(p));
    const removed = before.filter((p) => !perms.includes(p as PermissionKey));
    await audit(tx, ctx, {
      action: id ? "role.updated" : "role.created",
      summary: `${id ? "Updated" : "Created"} role "${input.name}"${added.length ? ` (+${added.length} permissions)` : ""}${removed.length ? ` (−${removed.length} permissions)` : ""}`,
      resourceType: "role",
      resourceId: roleId!,
      metadata: { added, removed },
    });
    return roleId!;
  });
}

export async function deleteRole(ctx: OrgContext, id: string) {
  ctx.require("roles.manage");
  await ctx.run(async (tx) => {
    const role = await loadRole(tx, ctx.orgId, id);
    if (role.systemKey) throw new ValidationError("Built-in roles can't be deleted, but you can edit their permissions.");
    const [inUse] = await tx
      .select({ n: count() })
      .from(organizationMemberships)
      .where(and(eq(organizationMemberships.roleId, role.id), ne(organizationMemberships.status, "removed")));
    if ((inUse?.n ?? 0) > 0) throw new ValidationError("Move team members to another role before deleting this one.");
    await tx.delete(roles).where(eq(roles.id, role.id));
    await audit(tx, ctx, { action: "role.deleted", summary: `Deleted role "${role.name}"`, resourceType: "role", resourceId: role.id });
  });
}

/* ─────────────────────────── Integrations ─────────────────────────── */

export async function listIntegrations(ctx: OrgContext) {
  ctx.require("integrations.manage");
  // Never select encrypted_config here.
  return ctx.run((tx) =>
    tx
      .select({
        provider: integrations.provider,
        status: integrations.status,
        displayInfo: integrations.displayInfo,
        updatedAt: integrations.updatedAt,
      })
      .from(integrations)
      .where(eq(integrations.organizationId, ctx.orgId)),
  );
}

const templateFields = {
  templateName: z
    .string()
    .trim()
    .max(512)
    .regex(/^[a-z0-9_]*$/, "Template names use lowercase letters, numbers and underscores")
    .optional()
    .transform((v) => v || undefined),
  templateLanguage: z
    .string()
    .trim()
    .max(15)
    .optional()
    .transform((v) => v || undefined),
};

export async function connectWhatsApp(
  ctx: OrgContext,
  input: { accessToken: string; phoneNumberId: string; templateName?: string; templateLanguage?: string; verify?: boolean },
) {
  ctx.require("integrations.manage");
  const config = z
    .object({
      accessToken: z.string().trim().min(20, "Paste the full access token"),
      phoneNumberId: z.string().trim().regex(/^[0-9]{5,30}$/, "Phone number ID is numeric"),
      ...templateFields,
    })
    .parse(input);
  const display: Record<string, string> = { phone: `ID ••••${config.phoneNumberId.slice(-4)}`, phoneNumberId: config.phoneNumberId };
  if (input.verify !== false) {
    const check = await WhatsAppCloudProvider.verify(config);
    if (!check.ok) throw new ValidationError(check.reason ?? "WhatsApp rejected these credentials.");
    if (check.displayPhone) display.phone = check.displayPhone;
    if (check.verifiedName) display.name = check.verifiedName;
  }
  if (config.templateName) display.template = `${config.templateName} (${config.templateLanguage ?? "en"})`;
  await ctx.run(async (tx) => {
    const values = {
      organizationId: ctx.orgId,
      provider: "whatsapp" as const,
      status: "connected" as const,
      encryptedConfig: encryptJson(config),
      displayInfo: display,
      connectedById: ctx.userId,
    };
    await tx
      .insert(integrations)
      .values(values)
      .onConflictDoUpdate({ target: [integrations.organizationId, integrations.provider], set: values });
    await audit(tx, ctx, { action: "integration.connected", summary: "Connected WhatsApp Business", resourceType: "integration" });
  });
}

async function loadWhatsApp(tx: Tx, orgId: string) {
  const [row] = await tx
    .select()
    .from(integrations)
    .where(and(eq(integrations.organizationId, orgId), eq(integrations.provider, "whatsapp")))
    .limit(1);
  if (!row || row.status !== "connected" || !row.encryptedConfig) throw new ValidationError("Connect WhatsApp first.");
  return { row, config: decryptJson<WhatsAppConfig>(row.encryptedConfig) };
}

/** Sets (or clears) the approved template used outside WhatsApp's 24-hour window. */
export async function saveWhatsAppTemplate(ctx: OrgContext, input: { templateName?: string; templateLanguage?: string }) {
  ctx.require("integrations.manage");
  const t = z.object(templateFields).parse(input);
  await ctx.run(async (tx) => {
    const { row, config } = await loadWhatsApp(tx, ctx.orgId);
    const next: WhatsAppConfig = { ...config, templateName: t.templateName, templateLanguage: t.templateName ? (t.templateLanguage ?? "en") : undefined };
    const display: Record<string, string> = { ...row.displayInfo, phoneNumberId: config.phoneNumberId };
    if (next.templateName) display.template = `${next.templateName} (${next.templateLanguage})`;
    else delete display.template;
    await tx.update(integrations).set({ encryptedConfig: encryptJson(next), displayInfo: display }).where(eq(integrations.id, row.id));
    await audit(tx, ctx, { action: "integration.updated", summary: "Updated the WhatsApp message template", resourceType: "integration" });
  });
}

/**
 * Sends a real test message. Uses the church's approved template if set,
 * otherwise Meta's built-in "hello_world" template (available on every new
 * WhatsApp Business account), because templates work even outside the
 * 24-hour window.
 */
export async function sendWhatsAppTest(ctx: OrgContext, rawPhone: string) {
  ctx.require("integrations.manage");
  const config = await ctx.run(async (tx) => (await loadWhatsApp(tx, ctx.orgId)).config);
  const to = toWhatsAppNumber(rawPhone, ctx.org.country, ctx.org.timezone);
  if (!to) throw new ValidationError("Enter a full phone number, e.g. +234 803 123 4567.");
  const wa = new WhatsAppCloudProvider(config);
  const r = config.templateName
    ? await wa.sendTemplate(to, config.templateName, config.templateLanguage ?? "en", [`This is a test message from ${ctx.org.name} on KOIN.`])
    : await wa.sendTemplate(to, "hello_world", "en_US");
  if (!r.ok) throw new ValidationError(r.reason);
  return `+${to}`;
}

export async function disconnectIntegration(ctx: OrgContext, provider: "whatsapp" | "sms") {
  ctx.require("integrations.manage");
  await ctx.run(async (tx) => {
    await tx
      .update(integrations)
      .set({ status: "disconnected", encryptedConfig: null, displayInfo: {} })
      .where(and(eq(integrations.organizationId, ctx.orgId), eq(integrations.provider, provider)));
    await audit(tx, ctx, { action: "integration.disconnected", summary: `Disconnected ${provider}`, resourceType: "integration" });
  });
}

/* ─────────────────────────── Billing ─────────────────────────── */

export async function billingOverview(ctx: OrgContext) {
  ctx.require("billing.manage");
  return ctx.run(async (tx) => {
    const plan = await getPlan(tx, ctx.orgId);
    const used = await usage(tx, ctx.orgId);
    const [sub] = await tx.select().from(subscriptions).where(eq(subscriptions.organizationId, ctx.orgId));
    const plans = await tx.select().from(subscriptionPlans).orderBy(asc(subscriptionPlans.sortOrder));
    return { plan, usage: used, subscription: sub ?? null, plans };
  });
}

/**
 * Plan changes. Payment processing isn't connected yet, so moving to a paid
 * plan is not self-serve: we record nothing and tell the admin how to proceed.
 * Downgrading to Free is allowed if current usage fits.
 */
export async function changePlan(ctx: OrgContext, code: string) {
  ctx.require("billing.manage");
  const plan = PLANS.find((p) => p.code === code);
  if (!plan) throw new NotFoundError("We couldn't find that plan.");
  if (plan.code !== "free") {
    throw new ValidationError("Online payments aren't enabled yet. Contact Grove Connect to upgrade — your workspace keeps working in the meantime.");
  }
  await ctx.run(async (tx) => {
    const used = await usage(tx, ctx.orgId);
    for (const [k, max] of Object.entries(plan.limits)) {
      if (max !== null && used[k as keyof typeof used] > max) {
        throw new ValidationError("Your current usage is above the Free plan's limits.");
      }
    }
    await tx.update(subscriptions).set({ planCode: "free", status: "active" }).where(eq(subscriptions.organizationId, ctx.orgId));
    await audit(tx, ctx, { action: "billing.plan_changed", summary: "Changed plan to Free", resourceType: "subscription" });
  });
}

export async function teamMembersByIds(tx: Tx, orgId: string, ids: string[]) {
  if (!ids.length) return [];
  return tx
    .select({ id: users.id, name: users.name })
    .from(organizationMemberships)
    .innerJoin(users, eq(users.id, organizationMemberships.userId))
    .where(and(eq(organizationMemberships.organizationId, orgId), inArray(users.id, ids)));
}
