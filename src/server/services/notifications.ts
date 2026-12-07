import "server-only";
import { and, count, desc, eq, isNull, or, sql } from "drizzle-orm";
import { NOTIFICATION_TYPES, WHATSAPP_NOTIFICATION_TYPES, type NotificationType } from "@/lib/constants";
import type { Ctx } from "@/server/authz/context";
import type { Tx } from "@/server/db";
import type { PermissionKey } from "@/lib/permissions";
import { notificationPreferences, notifications, organizationMemberships, pushSubscriptions, organizationSettings, rolePermissions, roles } from "@/server/db/schema";
import { enqueueJob } from "./jobs";

type Channels = { inApp: boolean; email: boolean; whatsapp: boolean; push: boolean };
const FALLBACK: Channels = { inApp: true, email: false, whatsapp: false, push: true };

async function channelsFor(tx: Tx, orgId: string, userId: string, type: NotificationType): Promise<Channels> {
  const [pref] = await tx
    .select()
    .from(notificationPreferences)
    .where(
      and(
        eq(notificationPreferences.organizationId, orgId),
        eq(notificationPreferences.userId, userId),
        eq(notificationPreferences.type, type),
      ),
    )
    .limit(1);
  if (pref) return { inApp: pref.inApp, email: pref.email, whatsapp: pref.whatsapp, push: pref.push };
  const [settings] = await tx
    .select({ defaults: organizationSettings.notificationDefaults })
    .from(organizationSettings)
    .where(eq(organizationSettings.organizationId, orgId))
    .limit(1);
  const d = settings?.defaults?.[type];
  // Push is on unless switched off: it only reaches devices the person turned it on for.
  return d ? { ...d, push: d.push ?? true } : FALLBACK;
}

/**
 * Notifies a team member, honouring their preferences (falling back to the
 * church's defaults). In-app is written immediately; email and WhatsApp
 * (team alerts only, see team-whatsapp.ts) and push (see push.ts) are queued.
 */
export async function notify(
  tx: Tx,
  orgId: string,
  n: { userId: string | null | undefined; type: NotificationType; title: string; body?: string; href?: string },
) {
  if (!n.userId) return;
  const ch = await channelsFor(tx, orgId, n.userId, n.type);
  if (ch.inApp) {
    await tx.insert(notifications).values({
      organizationId: orgId,
      userId: n.userId,
      type: n.type,
      title: n.title,
      body: n.body,
      href: n.href,
    });
  }
  if (ch.email) {
    await enqueueJob(tx, orgId, "notification_email", { userId: n.userId, title: n.title, body: n.body ?? "", href: n.href ?? "" });
  }
  if (ch.whatsapp && WHATSAPP_NOTIFICATION_TYPES.includes(n.type)) {
    await enqueueJob(tx, orgId, "notification_whatsapp", { userId: n.userId, type: n.type, title: n.title, href: n.href ?? "" });
  }
  if (ch.push && (await hasPushDevice(tx, n.userId))) {
    await enqueueJob(tx, orgId, "notification_push", { userId: n.userId, type: n.type, title: n.title, href: n.href ?? "" });
  }
}

async function hasPushDevice(tx: Tx, userId: string) {
  const [d] = await tx.select({ id: pushSubscriptions.id }).from(pushSubscriptions).where(eq(pushSubscriptions.userId, userId)).limit(1);
  return !!d;
}

export async function listNotifications(ctx: Ctx & { userId: string }, limit = 30) {
  return ctx.run((tx) =>
    tx
      .select()
      .from(notifications)
      .where(and(eq(notifications.organizationId, ctx.orgId), eq(notifications.userId, ctx.userId)))
      .orderBy(desc(notifications.createdAt))
      .limit(limit),
  );
}

export async function unreadCount(ctx: Ctx & { userId: string }) {
  const [row] = await ctx.run((tx) =>
    tx
      .select({ n: count() })
      .from(notifications)
      .where(and(eq(notifications.organizationId, ctx.orgId), eq(notifications.userId, ctx.userId), isNull(notifications.readAt))),
  );
  return row?.n ?? 0;
}

export async function markNotificationsRead(ctx: Ctx & { userId: string }, id?: string) {
  await ctx.run((tx) =>
    tx
      .update(notifications)
      .set({ readAt: new Date() })
      .where(
        and(
          eq(notifications.organizationId, ctx.orgId),
          eq(notifications.userId, ctx.userId),
          isNull(notifications.readAt),
          id ? eq(notifications.id, id) : undefined,
        ),
      ),
  );
}

export async function getPreferences(ctx: Ctx & { userId: string }) {
  return ctx.run(async (tx) => {
    const out: Record<string, Channels> = {};
    for (const t of NOTIFICATION_TYPES) out[t.key] = await channelsFor(tx, ctx.orgId, ctx.userId, t.key);
    return out;
  });
}

/** `push` left out keeps the stored choice (the Push column only shows on devices with push on). */
export async function savePreferences(ctx: Ctx & { userId: string }, prefs: Record<string, Omit<Channels, "push"> & { push?: boolean }>) {
  await ctx.run(async (tx) => {
    for (const t of NOTIFICATION_TYPES) {
      const p = prefs[t.key];
      if (!p) continue;
      await tx
        .insert(notificationPreferences)
        .values({ organizationId: ctx.orgId, userId: ctx.userId, type: t.key, ...p, push: p.push ?? true })
        .onConflictDoUpdate({
          target: [notificationPreferences.organizationId, notificationPreferences.userId, notificationPreferences.type],
          set: p.push === undefined ? { inApp: p.inApp, email: p.email, whatsapp: p.whatsapp } : p,
        });
    }
  });
}

/** Active team members who hold a permission through their role (owners always count). Used to pick who hears about new public submissions. */
export async function teamWithPermission(tx: Tx, orgId: string, permission: PermissionKey, limit = 15) {
  const rows = await tx
    .selectDistinct({ userId: organizationMemberships.userId })
    .from(organizationMemberships)
    .innerJoin(roles, eq(roles.id, organizationMemberships.roleId))
    .leftJoin(rolePermissions, and(eq(rolePermissions.roleId, roles.id), eq(rolePermissions.permissionKey, permission)))
    .where(
      and(
        eq(organizationMemberships.organizationId, orgId),
        eq(organizationMemberships.status, "active"),
        or(eq(roles.isOwner, true), sql`${rolePermissions.permissionKey} is not null`),
      ),
    )
    .limit(limit);
  return rows.map((r) => r.userId).filter((u): u is string => !!u);
}
