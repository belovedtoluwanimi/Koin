import "server-only";
import { and, asc, count, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import { z } from "zod";
import type { OrgContext } from "@/server/authz/context";
import { systemCtx } from "@/server/authz/context";
import { randomToken } from "@/server/auth/crypto";
import { db, runAsSystem, runInTenant } from "@/server/db";
import { networkAdmins, networks, organizationMemberships, organizations, people, users } from "@/server/db/schema";
import { ForbiddenError, NotFoundError, ValidationError } from "@/server/errors";
import { audit } from "./audit";
import { getPlan } from "./limits";
import { slugify } from "./organizations";
import { dashboardKpis } from "./reports";

/**
 * Networks (branches, first step). A network groups several churches under one leadership. Its admins
 * see combined COUNTS for its churches, never names or anything personal: every number is computed
 * inside each church's own tenant scope, and only totals leave it. A church joins only when one of its
 * own administrators (organization.manage) opens the network's link and agrees, and can leave any time.
 */

export type Network = { id: string; name: string; slug: string; joinToken: string };

const nameSchema = z.string().trim().min(2, "Give the network a name.").max(100);
const newToken = () => randomToken(18).replace(/[^A-Za-z0-9]/g, "").slice(0, 24) || randomToken(12);

async function uniqueNetworkSlug(name: string) {
  const root = slugify(name) || "network";
  const taken = new Set((await db().select({ slug: networks.slug }).from(networks).where(sql`${networks.slug} like ${`${root}%`}`)).map((r) => r.slug));
  if (!taken.has(root)) return root;
  for (let i = 2; i < 1000; i++) if (!taken.has(`${root}-${i}`)) return `${root}-${i}`;
  return `${root}-${Date.now().toString(36)}`;
}

/** The church's network, if any, with its other churches' names and its admins' names. */
export async function churchNetwork(ctx: OrgContext) {
  ctx.require("organization.manage");
  const [org] = await db().select({ networkId: organizations.networkId, joinedAt: organizations.networkJoinedAt }).from(organizations).where(eq(organizations.id, ctx.orgId));
  if (!org?.networkId) return null;
  const [n] = await db().select().from(networks).where(eq(networks.id, org.networkId));
  if (!n) return null;
  const [churches, admins] = await Promise.all([networkChurchList(n.id), networkAdminList(n.id)]);
  return { id: n.id, name: n.name, slug: n.slug, joinedAt: org.joinedAt, churches, admins, isAdmin: admins.some((a) => a.userId === ctx.userId) };
}

/** Branches come with the Growth plan and above (on Free and Starter, a church can't start or join a network). */
const PLANS_WITHOUT_NETWORKS = new Set(["free", "starter"]);
export async function networksAllowed(ctx: OrgContext) {
  const plan = await ctx.run((tx) => getPlan(tx, ctx.orgId));
  return { allowed: !!plan && !PLANS_WITHOUT_NETWORKS.has(plan.code), planName: plan?.name ?? "current" };
}
async function requireNetworksPlan(ctx: OrgContext) {
  const { allowed, planName } = await networksAllowed(ctx);
  if (!allowed) throw new ValidationError(`Branches aren't part of the ${planName} plan. They come with Growth and above: see Administration → Billing.`);
}

/** Starts a network with this church as its first member and the signed-in user as its admin. */
export async function createNetwork(ctx: OrgContext, rawName: string) {
  ctx.require("organization.manage");
  const name = nameSchema.parse(rawName);
  const [org] = await db().select({ networkId: organizations.networkId }).from(organizations).where(eq(organizations.id, ctx.orgId));
  if (org?.networkId) throw new ValidationError("This church is already part of a network. Leave it first to start a new one.");
  await requireNetworksPlan(ctx);
  const slug = await uniqueNetworkSlug(name);
  const n = await runAsSystem(async (tx) => {
    const [row] = await tx.insert(networks).values({ name, slug, joinToken: newToken(), createdById: ctx.userId }).returning();
    await tx.insert(networkAdmins).values({ networkId: row!.id, userId: ctx.userId, addedById: ctx.userId });
    await tx.update(organizations).set({ networkId: row!.id, networkJoinedAt: new Date() }).where(eq(organizations.id, ctx.orgId));
    return row!;
  });
  await ctx.run((tx) => audit(tx, ctx, { action: "network.created", summary: `Started the network "${name}" with this church in it` }));
  return n;
}

/** What someone opening a join link sees: the network's name. */
export async function networkByToken(token: string) {
  if (!/^[A-Za-z0-9]{8,40}$/.test(token)) return null;
  const [n] = await db().select({ id: networks.id, name: networks.name, slug: networks.slug }).from(networks).where(eq(networks.joinToken, token));
  return n ?? null;
}

/** A church's administrator agrees to join a network through its link. */
export async function joinNetwork(ctx: OrgContext, token: string) {
  ctx.require("organization.manage");
  const n = await networkByToken(token);
  if (!n) throw new NotFoundError("This link doesn't work any more. Ask the network for a new one.");
  const [org] = await db().select({ networkId: organizations.networkId, isDemo: organizations.isDemo }).from(organizations).where(eq(organizations.id, ctx.orgId));
  if (org?.networkId === n.id) return n;
  if (org?.networkId) throw new ValidationError("This church is already part of another network. Leave it first in Administration → Network.");
  await requireNetworksPlan(ctx);
  await runAsSystem((tx) => tx.update(organizations).set({ networkId: n.id, networkJoinedAt: new Date() }).where(and(eq(organizations.id, ctx.orgId), isNull(organizations.networkId))));
  await ctx.run((tx) => audit(tx, ctx, { action: "network.joined", summary: `Joined the network "${n.name}": its admins can now see this church's combined numbers` }));
  return n;
}

/** The church leaves its network. Its admins stop seeing its numbers at once. */
export async function leaveNetwork(ctx: OrgContext) {
  ctx.require("organization.manage");
  const current = await churchNetwork(ctx);
  if (!current) return;
  await runAsSystem((tx) => tx.update(organizations).set({ networkId: null, networkJoinedAt: null }).where(eq(organizations.id, ctx.orgId)));
  await ctx.run((tx) => audit(tx, ctx, { action: "network.left", summary: `Left the network "${current.name}"` }));
}

/* ─────────────────────────── For network admins ─────────────────────────── */

/** Networks the user runs. */
export async function myNetworks(userId: string) {
  return db()
    .select({ id: networks.id, name: networks.name, slug: networks.slug })
    .from(networkAdmins)
    .innerJoin(networks, eq(networks.id, networkAdmins.networkId))
    .where(eq(networkAdmins.userId, userId))
    .orderBy(asc(networks.name));
}

/** The network at `slug`, only if `userId` is one of its admins (otherwise it looks like it doesn't exist). */
export async function networkForAdmin(userId: string, slug: string): Promise<Network | null> {
  if (!/^[a-z0-9-]{1,64}$/.test(slug)) return null;
  const [n] = await db()
    .select({ id: networks.id, name: networks.name, slug: networks.slug, joinToken: networks.joinToken })
    .from(networks)
    .innerJoin(networkAdmins, and(eq(networkAdmins.networkId, networks.id), eq(networkAdmins.userId, userId)))
    .where(eq(networks.slug, slug));
  return n ?? null;
}

async function requireAdmin(userId: string, networkId: string) {
  const [a] = await db().select({ userId: networkAdmins.userId }).from(networkAdmins).where(and(eq(networkAdmins.networkId, networkId), eq(networkAdmins.userId, userId)));
  if (!a) throw new ForbiddenError();
}

async function networkChurchList(networkId: string) {
  return db()
    .select({ id: organizations.id, name: organizations.name, slug: organizations.slug, city: organizations.city, joinedAt: organizations.networkJoinedAt })
    .from(organizations)
    .where(and(eq(organizations.networkId, networkId), isNull(organizations.deletedAt), isNull(organizations.deletionScheduledFor)))
    .orderBy(asc(organizations.name));
}

async function networkAdminList(networkId: string) {
  return db()
    .select({ userId: users.id, name: users.name, email: users.email })
    .from(networkAdmins)
    .innerJoin(users, eq(users.id, networkAdmins.userId))
    .where(eq(networkAdmins.networkId, networkId))
    .orderBy(asc(users.name));
}

export const networkChurches = (n: Network) => networkChurchList(n.id);
export const networkAdminsOf = (n: Network) => networkAdminList(n.id);

export type BranchNumbers = {
  id: string;
  name: string;
  city: string | null;
  people: number;
  newPeople: number;
  firstTimers: number;
  lastWeek: number;
  averageAttendance: number;
  groupConnected: number;
  groupActive: number;
  careOpen: number;
  prayerNew: number;
};

/**
 * Combined numbers for each church in the network, this month (each in the church's own time zone).
 * Counts only: computed inside each church's tenant scope, nothing identifying is returned.
 */
export async function networkOverview(n: Network) {
  const churches = await networkChurchList(n.id);
  const rows: BranchNumbers[] = [];
  for (const c of churches) {
    const ctx = systemCtx(c.id);
    const [k, [p]] = await Promise.all([
      dashboardKpis(ctx),
      runInTenant(c.id, null, (tx) => tx.select({ n: count() }).from(people).where(and(eq(people.organizationId, c.id), isNull(people.deletedAt), ne(people.status, "inactive")))),
    ]);
    rows.push({
      id: c.id,
      name: c.name,
      city: c.city,
      people: p?.n ?? 0,
      newPeople: k.newPeople ?? 0,
      firstTimers: k.firstTimers?.thisMonth ?? 0,
      lastWeek: k.attendance?.lastWeek ?? 0,
      averageAttendance: k.attendance?.average ?? 0,
      groupConnected: k.groupConnection?.connected ?? 0,
      groupActive: k.groupConnection?.active ?? 0,
      careOpen: k.care?.open ?? 0,
      prayerNew: k.prayer?.newThisMonth ?? 0,
    });
  }
  const sum = (f: (r: BranchNumbers) => number) => rows.reduce((s, r) => s + f(r), 0);
  const total = {
    churches: rows.length,
    people: sum((r) => r.people),
    newPeople: sum((r) => r.newPeople),
    firstTimers: sum((r) => r.firstTimers),
    lastWeek: sum((r) => r.lastWeek),
    averageAttendance: sum((r) => r.averageAttendance),
    groupConnected: sum((r) => r.groupConnected),
    groupActive: sum((r) => r.groupActive),
    careOpen: sum((r) => r.careOpen),
    prayerNew: sum((r) => r.prayerNew),
  };
  return { rows, total };
}

export async function renameNetwork(userId: string, networkId: string, rawName: string) {
  await requireAdmin(userId, networkId);
  const name = nameSchema.parse(rawName);
  await db().update(networks).set({ name, updatedAt: new Date() }).where(eq(networks.id, networkId));
}

/** A new join link; the old one stops working. */
export async function newJoinLink(userId: string, networkId: string) {
  await requireAdmin(userId, networkId);
  await db().update(networks).set({ joinToken: newToken(), updatedAt: new Date() }).where(eq(networks.id, networkId));
}

/** Takes a church out of the network (its own administrators are told in its audit log). */
export async function removeChurch(userId: string, networkId: string, orgId: string) {
  await requireAdmin(userId, networkId);
  if (!z.uuid().safeParse(orgId).success) throw new NotFoundError();
  const [n] = await db().select({ name: networks.name }).from(networks).where(eq(networks.id, networkId));
  const [done] = await runAsSystem((tx) =>
    tx.update(organizations).set({ networkId: null, networkJoinedAt: null }).where(and(eq(organizations.id, orgId), eq(organizations.networkId, networkId))).returning({ id: organizations.id }),
  );
  if (!done) throw new NotFoundError("That church isn't in this network.");
  await runInTenant(orgId, null, (tx) => audit(tx, { orgId, userId }, { action: "network.removed", summary: `Removed from the network "${n?.name ?? ""}" by one of its admins` }));
}

/**
 * Adds an admin by email. They must already be on the team of one of the network's churches, so this
 * can't be used to find out who has a KOIN account.
 */
export async function addAdmin(userId: string, networkId: string, rawEmail: string) {
  await requireAdmin(userId, networkId);
  const email = z.email("Enter a valid email address.").parse(rawEmail.trim().toLowerCase());
  const churchIds = (await networkChurchList(networkId)).map((c) => c.id);
  const [u] = churchIds.length
    ? await runAsSystem((tx) =>
        tx
          .selectDistinct({ id: users.id, name: users.name })
          .from(users)
          .innerJoin(organizationMemberships, eq(organizationMemberships.userId, users.id))
          .where(and(eq(users.email, email), inArray(organizationMemberships.organizationId, churchIds), eq(organizationMemberships.status, "active"), eq(users.isDemo, false))),
      )
    : [];
  if (!u) throw new ValidationError("They need to be on the team of one of the network's churches first.", { email: ["Not on any of the network's teams"] });
  await db().insert(networkAdmins).values({ networkId, userId: u.id, addedById: userId }).onConflictDoNothing();
  return u.name;
}

export async function removeAdmin(userId: string, networkId: string, adminId: string) {
  await requireAdmin(userId, networkId);
  const admins = await networkAdminList(networkId);
  if (!admins.some((a) => a.userId === adminId)) throw new NotFoundError();
  if (admins.length === 1) throw new ValidationError("A network needs at least one admin.");
  await db().delete(networkAdmins).where(and(eq(networkAdmins.networkId, networkId), eq(networkAdmins.userId, adminId)));
}
