import "server-only";
import { and, desc, eq, gt, isNull, or, sql } from "drizzle-orm";
import { z } from "zod";
import type { OrgContext } from "@/server/authz/context";
import type { SessionUser } from "@/server/auth/session";
import { runAsSystem, type Tx } from "@/server/db";
import { q } from "@/server/db/sql";
import { organizationMemberships, organizations, platformAnnouncementReads, platformAnnouncements, roles, users } from "@/server/db/schema";
import { appUrl, sendEmail } from "@/server/email";
import { NotFoundError } from "@/server/errors";
import { requirePlatformAdmin } from "./billing";

/**
 * Announcements from the KOIN team to every church: new features, planned
 * maintenance, policy changes. Written in /platform by KOIN staff
 * (PLATFORM_ADMIN_EMAILS) and shown on every church's Announcements page.
 */

const optionalUrl = z
  .string()
  .trim()
  .max(500)
  .transform((v) => (v && !/^https?:\/\//i.test(v) ? `https://${v}` : v))
  .refine((v) => v === "" || z.url().safeParse(v).success, "Enter a web address, like https://example.com");

export const platformAnnouncementInput = z
  .object({
    title: z.string().trim().min(3, "Give the announcement a title").max(120),
    body: z.string().trim().min(3, "Write the announcement").max(4000),
    linkUrl: optionalUrl.default(""),
    linkLabel: z.string().trim().max(40).default(""),
    audience: z.enum(["everyone", "leaders"]).default("everyone"),
    important: z.boolean().default(false),
    showUntil: z
      .string()
      .trim()
      .default("")
      .refine((v) => v === "" || !Number.isNaN(Date.parse(v)), "Enter a valid date")
      .transform((v) => (v ? new Date(`${v}T23:59:59Z`) : null))
      .refine((v) => !v || v > new Date(), "Choose a date in the future"),
    email: z.boolean().default(false),
  })
  .superRefine((v, ctx) => {
    if (v.linkLabel && !v.linkUrl) ctx.addIssue({ code: "custom", path: ["linkUrl"], message: "Add the web address for the button" });
  });
export type PlatformAnnouncementInput = z.input<typeof platformAnnouncementInput>;

/** Church owners and pastors count as "leaders". */
const leaderRole = sql<boolean>`(${roles.isOwner} or ${roles.systemKey} = 'pastor')`;

/** Everyone a platform announcement reaches: active team members of churches that haven't been deleted. */
function recipients(tx: Tx, audience: "everyone" | "leaders") {
  return tx
    .selectDistinct({ id: users.id, email: users.email, name: users.name })
    .from(organizationMemberships)
    .innerJoin(organizations, eq(organizations.id, organizationMemberships.organizationId))
    .innerJoin(roles, eq(roles.id, organizationMemberships.roleId))
    .innerJoin(users, eq(users.id, organizationMemberships.userId))
    .where(and(eq(organizationMemberships.status, "active"), isNull(organizations.deletedAt), isNull(organizations.deletionScheduledFor), audience === "leaders" ? leaderRole : undefined));
}

export async function createPlatformAnnouncement(user: SessionUser | null, raw: PlatformAnnouncementInput) {
  requirePlatformAdmin(user);
  const v = platformAnnouncementInput.parse(raw);
  return runAsSystem(async (tx) => {
    const [a] = await tx
      .insert(platformAnnouncements)
      .values({
        title: v.title,
        body: v.body,
        linkUrl: v.linkUrl || null,
        linkLabel: v.linkLabel || null,
        audience: v.audience,
        important: v.important,
        showUntil: v.showUntil,
        createdById: user!.id,
      })
      .returning({ id: platformAnnouncements.id });
    const people = await recipients(tx, v.audience);
    return { id: a!.id, reach: people.length, email: v.email ? people : [] };
  });
}

/**
 * Emails a platform announcement. Run after the response (it can take a while
 * for many churches); failures for one address don't stop the rest.
 */
export async function emailPlatformAnnouncement(id: string, to: { email: string; name: string }[]) {
  const [a] = await runAsSystem((tx) => tx.select().from(platformAnnouncements).where(eq(platformAnnouncements.id, id)));
  if (!a) return 0;
  let sent = 0;
  for (const person of to) {
    const text = [
      `Hello ${person.name.split(" ")[0] || "there"},`,
      "",
      a.body,
      "",
      a.linkUrl ? `${a.linkLabel || "Find out more"}: ${a.linkUrl}\n` : "",
      `Read it in KOIN: ${appUrl("/login")}`,
      "",
      "— The KOIN team",
      "",
      "You're getting this because you serve on the team of a church that uses KOIN.",
    ]
      .filter((l, i, all) => !(l === "" && all[i - 1] === ""))
      .join("\n");
    const r = await sendEmail({ to: person.email, subject: `KOIN: ${a.title}`, text }).catch(() => ({ delivered: false }));
    if (r.delivered) sent++;
  }
  await runAsSystem((tx) => tx.update(platformAnnouncements).set({ emailedCount: sent }).where(eq(platformAnnouncements.id, id)));
  return sent;
}

/** For /platform: every announcement, with how many people it reaches and how many have seen it. */
export async function listPlatformAnnouncementsAdmin(user: SessionUser | null) {
  requirePlatformAdmin(user);
  return runAsSystem(async (tx) => {
    const rows = await tx
      .select({
        id: platformAnnouncements.id,
        title: platformAnnouncements.title,
        body: platformAnnouncements.body,
        linkUrl: platformAnnouncements.linkUrl,
        linkLabel: platformAnnouncements.linkLabel,
        audience: platformAnnouncements.audience,
        important: platformAnnouncements.important,
        showUntil: platformAnnouncements.showUntil,
        emailedCount: platformAnnouncements.emailedCount,
        createdAt: platformAnnouncements.createdAt,
        authorName: users.name,
        readCount: sql<number>`(select count(*)::int from ${platformAnnouncementReads} r where r.announcement_id = ${q(platformAnnouncements.id)})`,
      })
      .from(platformAnnouncements)
      .leftJoin(users, eq(users.id, platformAnnouncements.createdById))
      .where(isNull(platformAnnouncements.deletedAt))
      .orderBy(desc(platformAnnouncements.createdAt))
      .limit(100);
    const everyone = (await recipients(tx, "everyone")).length;
    const leaders = (await recipients(tx, "leaders")).length;
    const churches = await tx.$count(organizations, isNull(organizations.deletedAt));
    return { items: rows, reach: { everyone, leaders }, churches };
  });
}

export async function deletePlatformAnnouncement(user: SessionUser | null, id: string) {
  requirePlatformAdmin(user);
  if (!z.uuid().safeParse(id).success) throw new NotFoundError();
  await runAsSystem((tx) => tx.update(platformAnnouncements).set({ deletedAt: new Date() }).where(eq(platformAnnouncements.id, id)));
}

/** Is this person a leader (owner or pastor) in this church? */
async function isLeaderHere(ctx: OrgContext) {
  const [m] = await ctx.run((tx) =>
    tx
      .select({ leader: leaderRole })
      .from(organizationMemberships)
      .innerJoin(roles, eq(roles.id, organizationMemberships.roleId))
      .where(and(eq(organizationMemberships.organizationId, ctx.orgId), eq(organizationMemberships.userId, ctx.userId))),
  );
  return !!m?.leader;
}

const showing = (leader: boolean) =>
  and(
    isNull(platformAnnouncements.deletedAt),
    or(isNull(platformAnnouncements.showUntil), gt(platformAnnouncements.showUntil, sql`now()`)),
    leader ? undefined : eq(platformAnnouncements.audience, "everyone"),
    sql`${platformAnnouncements.createdAt} > now() - interval '120 days'`,
  );

/** The KOIN team's announcements this person should see, newest first. Opening the list marks them read. */
export async function platformAnnouncementsFor(ctx: OrgContext, { markRead = true } = {}) {
  const leader = await isLeaderHere(ctx);
  return runAsSystem(async (tx) => {
    const rows = await tx
      .select({
        id: platformAnnouncements.id,
        title: platformAnnouncements.title,
        body: platformAnnouncements.body,
        linkUrl: platformAnnouncements.linkUrl,
        linkLabel: platformAnnouncements.linkLabel,
        audience: platformAnnouncements.audience,
        important: platformAnnouncements.important,
        createdAt: platformAnnouncements.createdAt,
        read: sql<boolean>`exists (select 1 from ${platformAnnouncementReads} r where r.announcement_id = ${q(platformAnnouncements.id)} and r.user_id = ${ctx.userId})`,
      })
      .from(platformAnnouncements)
      .where(showing(leader))
      .orderBy(desc(platformAnnouncements.createdAt))
      .limit(10);
    const unread = rows.filter((r) => !r.read).map((r) => r.id);
    if (markRead && unread.length) {
      await tx
        .insert(platformAnnouncementReads)
        .values(unread.map((id) => ({ announcementId: id, userId: ctx.userId })))
        .onConflictDoNothing();
    }
    return rows;
  });
}

/** Unread KOIN announcements for the menu badge, and the newest important one for the banner. */
export async function unreadPlatformAnnouncements(ctx: OrgContext) {
  const leader = await isLeaderHere(ctx);
  return runAsSystem(async (tx) => {
    const rows = await tx
      .select({ id: platformAnnouncements.id, title: platformAnnouncements.title, important: platformAnnouncements.important })
      .from(platformAnnouncements)
      .where(
        and(
          showing(leader),
          sql`not exists (select 1 from ${platformAnnouncementReads} r where r.announcement_id = ${q(platformAnnouncements.id)} and r.user_id = ${ctx.userId})`,
        ),
      )
      .orderBy(desc(platformAnnouncements.createdAt));
    return { count: rows.length, important: rows.find((r) => r.important) ?? null };
  });
}

