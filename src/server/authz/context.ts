import "server-only";
import { and, eq, isNull } from "drizzle-orm";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { ALL_PERMISSIONS, isPermissionKey, type PermissionKey } from "@/lib/permissions";
import { getSessionUser, type SessionUser } from "@/server/auth/session";
import { db, runAsUser, runInTenant, type Tx } from "@/server/db";
import { organizationMemberships, organizationSettings, organizations, rolePermissions, roles, sessions } from "@/server/db/schema";
import { ForbiddenError, NotFoundError, UnauthorizedError } from "@/server/errors";

/** The minimal context every service needs. Satisfied by OrgContext and systemCtx(). */
export type Ctx = {
  orgId: string;
  /** Acting user; null for system actions (public forms, automations, cron). */
  userId: string | null;
  can: (permission: PermissionKey) => boolean;
  require: (permission: PermissionKey) => void;
  run: <T>(fn: (tx: Tx) => Promise<T>) => Promise<T>;
};

export type OrgContext = Ctx & {
  userId: string;
  user: SessionUser;
  org: {
    id: string;
    slug: string;
    name: string;
    timezone: string;
    country: string | null;
    logoFileId: string | null;
    onboarded: boolean;
    /** Set while the owner has asked for the church to be deleted: it's closed until then. */
    deletion?: { scheduledFor: Date; requestedAt: Date | null } | null;
    /** The public demo church: everything is read-only. */
    demo?: boolean;
    /** The church's sign-in rules (Administration → Security). */
    security?: { requireTwoFactor: "off" | "leaders" | "everyone"; idleTimeoutMinutes: number | null };
  };
  membership: { id: string; roleId: string; roleName: string; isOwner: boolean; title: string | null };
  permissions: ReadonlySet<PermissionKey>;
  can: (permission: PermissionKey) => boolean;
  canAny: (...permissions: PermissionKey[]) => boolean;
};

/** Pure function so it can be unit-tested: role permissions + member grants − member revocations. */
export function effectivePermissions(input: {
  isOwner: boolean;
  rolePermissions: string[];
  granted: string[];
  revoked: string[];
}): Set<PermissionKey> {
  if (input.isOwner) return new Set(ALL_PERMISSIONS);
  const set = new Set<PermissionKey>();
  for (const p of [...input.rolePermissions, ...input.granted]) if (isPermissionKey(p)) set.add(p);
  for (const p of input.revoked) if (isPermissionKey(p)) set.delete(p as PermissionKey);
  return set;
}

export function buildContext(
  user: SessionUser,
  org: OrgContext["org"],
  membership: OrgContext["membership"],
  permissions: Set<PermissionKey>,
): OrgContext {
  return {
    orgId: org.id,
    userId: user.id,
    user,
    org,
    membership,
    permissions,
    can: (p) => permissions.has(p),
    canAny: (...ps) => ps.some((p) => permissions.has(p)),
    require: (p) => {
      if (!permissions.has(p)) throw new ForbiddenError();
    },
    run: (fn) => runInTenant(org.id, user.id, fn),
  };
}

/**
 * Resolves the organization context for a signed-in user from the URL slug.
 * The slug is only a selector: access is granted solely by an ACTIVE membership
 * row for (organization, user). Non-members get `null` — indistinguishable from
 * a church that doesn't exist, so slugs can't be probed.
 */
export async function loadOrgContext(user: SessionUser, slug: string): Promise<OrgContext | null> {
  if (!/^[a-z0-9-]{2,64}$/.test(slug)) return null;
  const [org] = await db()
    .select({
      id: organizations.id,
      slug: organizations.slug,
      name: organizations.name,
      timezone: organizations.timezone,
      country: organizations.country,
      logoFileId: organizations.logoFileId,
      onboardingCompletedAt: organizations.onboardingCompletedAt,
      deletionScheduledFor: organizations.deletionScheduledFor,
      deletionRequestedAt: organizations.deletionRequestedAt,
      isDemo: organizations.isDemo,
    })
    .from(organizations)
    .where(and(eq(organizations.slug, slug), isNull(organizations.deletedAt)))
    .limit(1);
  if (!org) return null;

  return runInTenant(org.id, user.id, async (tx) => {
    const [m] = await tx
      .select({
        id: organizationMemberships.id,
        roleId: organizationMemberships.roleId,
        title: organizationMemberships.title,
        granted: organizationMemberships.grantedPermissions,
        revoked: organizationMemberships.revokedPermissions,
        lastActiveAt: organizationMemberships.lastActiveAt,
        roleName: roles.name,
        isOwner: roles.isOwner,
      })
      .from(organizationMemberships)
      .innerJoin(roles, eq(roles.id, organizationMemberships.roleId))
      .where(
        and(
          eq(organizationMemberships.organizationId, org.id),
          eq(organizationMemberships.userId, user.id),
          eq(organizationMemberships.status, "active"),
        ),
      )
      .limit(1);
    if (!m) return null;

    const rp = await tx
      .select({ key: rolePermissions.permissionKey })
      .from(rolePermissions)
      .where(eq(rolePermissions.roleId, m.roleId));
    const [sec] = await tx
      .select({ requireTwoFactor: organizationSettings.requireTwoFactor, idleTimeoutMinutes: organizationSettings.idleTimeoutMinutes })
      .from(organizationSettings)
      .where(eq(organizationSettings.organizationId, org.id));

    if (!org.isDemo && (!m.lastActiveAt || Date.now() - m.lastActiveAt.getTime() > 5 * 60 * 1000)) {
      await tx
        .update(organizationMemberships)
        .set({ lastActiveAt: new Date() })
        .where(eq(organizationMemberships.id, m.id));
    }

    const permissions = effectivePermissions({
      isOwner: m.isOwner,
      rolePermissions: rp.map((r) => r.key),
      granted: m.granted,
      revoked: m.revoked,
    });
    return buildContext(
      user,
      {
        id: org.id,
        slug: org.slug,
        name: org.name,
        timezone: org.timezone,
        country: org.country,
        logoFileId: org.logoFileId,
        onboarded: !!org.onboardingCompletedAt,
        demo: org.isDemo,
        deletion: org.deletionScheduledFor ? { scheduledFor: org.deletionScheduledFor, requestedAt: org.deletionRequestedAt } : null,
        security: {
          requireTwoFactor: (["off", "leaders", "everyone"] as const).find((p) => p === sec?.requireTwoFactor) ?? "off",
          idleTimeoutMinutes: sec?.idleTimeoutMinutes ?? null,
        },
      },
      { id: m.id, roleId: m.roleId, roleName: m.roleName, isOwner: m.isOwner, title: m.title },
      permissions,
    );
  });
}

/**
 * Context for trusted server-side flows that act on behalf of the church
 * rather than a signed-in user (public connect cards, automations, cron).
 * Never construct this from request input other than a verified org id.
 */
export function systemCtx(orgId: string): Ctx {
  return {
    orgId,
    userId: null,
    can: () => true,
    require: () => {},
    run: (fn) => runInTenant(orgId, null, fn),
  };
}

const getOrgContextCached = cache(async (slug: string) => {
  const user = await getSessionUser();
  if (!user) return null;
  return loadOrgContext(user, slug);
});

/** Permissions that make someone a church "leader" for the two-step policy: they can change who sees what, or see money and the audit trail. */
export const LEADER_PERMISSIONS: PermissionKey[] = [
  "users.manage",
  "roles.manage",
  "permissions.manage",
  "organization.manage",
  "integrations.manage",
  "billing.manage",
  "audit.view",
  "giving.manage",
];

/**
 * The church's sign-in rules, checked on every page and action:
 * "idle" — signed out after the church's inactivity limit;
 * "two_factor" — the church requires two-step verification and this person hasn't set it up.
 */
export function securityGate(ctx: OrgContext): "idle" | "two_factor" | null {
  const sec = ctx.org.security;
  if (!sec) return null;
  if (sec.idleTimeoutMinutes && (ctx.user.idleMs ?? 0) > sec.idleTimeoutMinutes * 60 * 1000) return "idle";
  const leader = isLeader(ctx);
  const required = sec.requireTwoFactor === "everyone" || (sec.requireTwoFactor === "leaders" && leader);
  if (required && !ctx.user.twoFactor) return "two_factor";
  return null;
}

export function isLeader(ctx: Pick<OrgContext, "membership" | "can">) {
  return ctx.membership.isOwner || LEADER_PERMISSIONS.some((p) => ctx.can(p));
}

async function endIdleSession(ctx: OrgContext) {
  // Pages can't clear cookies; deleting the row is enough — the cookie no longer matches anything.
  if (ctx.user.sessionId) await db().delete(sessions).where(eq(sessions.id, ctx.user.sessionId));
}

/** Options for the few places still open while a church is closed for deletion (the deletion page and data downloads). */
type GateOptions = { allowWhileDeleting?: boolean };

/** For pages: redirect to login when signed out; 404 when not a member. */
export async function requireOrgPage(slug: string, opts: GateOptions = {}): Promise<OrgContext> {
  const user = await getSessionUser();
  if (!user) redirect(`/login?next=/w/${encodeURIComponent(slug)}`);
  const ctx = await getOrgContextCached(slug);
  if (!ctx) notFound();
  const gate = securityGate(ctx);
  if (gate === "idle") {
    await endIdleSession(ctx);
    redirect(`/login?reason=idle&next=/w/${encodeURIComponent(slug)}`);
  }
  if (gate === "two_factor") redirect(`/account/security?required=${encodeURIComponent(slug)}`);
  if (ctx.org.deletion && !opts.allowWhileDeleting) redirect(`/w/${encodeURIComponent(slug)}/deleting`);
  return ctx;
}

/** For server actions and route handlers: throws typed errors instead of redirecting. */
export async function requireOrg(slug: string, permission?: PermissionKey, opts: GateOptions = {}): Promise<OrgContext> {
  const user = await getSessionUser();
  if (!user) throw new UnauthorizedError();
  if (typeof slug !== "string") throw new NotFoundError();
  const ctx = await getOrgContextCached(slug);
  if (!ctx) throw new NotFoundError();
  const gate = securityGate(ctx);
  if (gate === "idle") {
    await endIdleSession(ctx);
    throw new UnauthorizedError("You were signed out after a period of inactivity. Please sign in again.");
  }
  if (gate === "two_factor") throw new ForbiddenError(`${ctx.org.name} requires two-step verification. Turn it on in Your account → Security, then try again.`);
  if (ctx.org.deletion && !opts.allowWhileDeleting) {
    throw new ForbiddenError(`${ctx.org.name} is closed because it's scheduled for deletion on ${ctx.org.deletion.scheduledFor.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}.`);
  }
  if (permission) ctx.require(permission);
  return ctx;
}

export async function requireUserPage(next?: string): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) redirect(next ? `/login?next=${encodeURIComponent(next)}` : "/login");
  return user;
}

/** Organizations the signed-in user belongs to (for the workspace switcher). */
export async function listMyOrganizations(userId: string) {
  return runAsUser(userId, (tx) =>
    tx
      .select({
        id: organizations.id,
        slug: organizations.slug,
        name: organizations.name,
        logoFileId: organizations.logoFileId,
        onboarded: organizations.onboardingCompletedAt,
      })
      .from(organizationMemberships)
      .innerJoin(organizations, eq(organizations.id, organizationMemberships.organizationId))
      .where(
        and(
          eq(organizationMemberships.userId, userId),
          eq(organizationMemberships.status, "active"),
          isNull(organizations.deletedAt),
        ),
      )
      .orderBy(organizations.name),
  );
}
