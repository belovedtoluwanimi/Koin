import "server-only";
import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import type { OrgContext } from "@/server/authz/context";
import type { Tx } from "@/server/db";
import { q } from "@/server/db/sql";
import { announcementReads, announcements, broadcasts, messages, organizationMemberships, organizations, roles, users } from "@/server/db/schema";
import { appUrl } from "@/server/email";
import { NotFoundError } from "@/server/errors";
import { audit } from "./audit";
import { audienceSchema, createBroadcast } from "./broadcasts";
import { uploadImage } from "./files";
import { notify } from "./notifications";

/** Built-in roles that count as "leaders" for a leaders-only announcement. */
const LEADER_ROLE_KEYS = ["owner", "pastor", "followup_leader", "sunday_school_superintendent", "house_fellowship_coordinator", "discipleship_leader"];

export const MAX_ANNOUNCEMENT_IMAGE = 3 * 1024 * 1024;

const optionalUrl = z
  .string()
  .trim()
  .max(500)
  .transform((v) => (v && !/^https?:\/\//i.test(v) ? `https://${v}` : v))
  .refine((v) => v === "" || z.url().safeParse(v).success, "Enter a web address, like https://example.com");

export const announcementInput = z
  .object({
    title: z.string().trim().min(3, "Give the announcement a title").max(120),
    body: z.string().trim().min(3, "Write the announcement").max(3000),
    linkUrl: optionalUrl.default(""),
    linkLabel: z.string().trim().max(40).default(""),
    teamAudience: z.enum(["everyone", "leaders", "none"]).default("everyone"),
    important: z.boolean().default(false),
    pinned: z.boolean().default(false),
    whatsapp: z.boolean().default(false),
    /** Show it in the member app (anything sent to members on WhatsApp shows there too). */
    memberApp: z.boolean().default(false),
    audience: audienceSchema.optional(),
  })
  .superRefine((v, ctx) => {
    if (v.teamAudience === "none" && !v.whatsapp && !v.memberApp) ctx.addIssue({ code: "custom", path: ["teamAudience"], message: "Choose who should get this announcement" });
    if (v.linkLabel && !v.linkUrl) ctx.addIssue({ code: "custom", path: ["linkUrl"], message: "Add the web address for the button" });
  });
export type AnnouncementInput = z.input<typeof announcementInput>;

const isLeaderRole = (roleKey: string | null, isOwner: boolean) => isOwner || (!!roleKey && LEADER_ROLE_KEYS.includes(roleKey));

async function viewer(tx: Tx, ctx: OrgContext) {
  const [m] = await tx
    .select({ roleKey: roles.systemKey, isOwner: roles.isOwner })
    .from(organizationMemberships)
    .innerJoin(roles, eq(roles.id, organizationMemberships.roleId))
    .where(and(eq(organizationMemberships.organizationId, ctx.orgId), eq(organizationMemberships.userId, ctx.userId)));
  const manager = ctx.can("announcements.manage");
  return { manager, leader: manager || isLeaderRole(m?.roleKey ?? null, !!m?.isOwner) };
}

/** What a team member may see: everyone-announcements, leaders-only if they lead, and all of it for those who post. */
function visibleTo(v: { manager: boolean; leader: boolean }) {
  if (v.manager) return undefined;
  return v.leader ? inArray(announcements.teamAudience, ["everyone", "leaders"]) : eq(announcements.teamAudience, "everyone");
}

/** The text sent on WhatsApp: bold title, the message, the button link, and a link to the announcement page. */
export function whatsappText(a: { title: string; body: string; linkUrl?: string | null; linkLabel?: string | null }, pageUrl?: string | null) {
  const parts = [`*${a.title.trim()}*`, a.body.trim()];
  if (a.linkUrl) parts.push(`${a.linkLabel?.trim() || "More"}: ${a.linkUrl}`);
  if (pageUrl) parts.push(pageUrl);
  return parts.join("\n\n");
}

export function imageUrlFor(fileId: string | null | undefined) {
  return fileId ? appUrl(`/api/files/${fileId}`) : null;
}

/**
 * Posts an announcement: shows it to the team (with a notification for everyone it's for)
 * and, when asked, sends it to members on WhatsApp as a broadcast with the image.
 */
export async function createAnnouncement(ctx: OrgContext, raw: AnnouncementInput, image: File | null) {
  ctx.require("announcements.manage");
  const input = announcementInput.parse(raw);
  if (input.whatsapp) {
    ctx.require("messages.send");
    ctx.require("messages.manage");
  }
  return ctx.run(async (tx) => {
    const imageFileId = image && image.size > 0 ? await uploadImage(ctx, image, { isPublic: true, purpose: "announcement image", maxBytes: MAX_ANNOUNCEMENT_IMAGE, tx }) : null;
    const [org] = await tx.select({ slug: organizations.slug }).from(organizations).where(eq(organizations.id, ctx.orgId));
    if (input.pinned) await tx.update(announcements).set({ pinned: false }).where(and(eq(announcements.organizationId, ctx.orgId), eq(announcements.pinned, true)));
    const [a] = await tx
      .insert(announcements)
      .values({
        organizationId: ctx.orgId,
        title: input.title,
        body: input.body,
        imageFileId,
        linkUrl: input.linkUrl || null,
        linkLabel: input.linkLabel || null,
        teamAudience: input.teamAudience,
        important: input.important,
        pinned: input.pinned,
        isPublic: input.whatsapp || input.memberApp,
        createdById: ctx.userId,
      })
      .returning();

    let broadcast: { id: string; automatic: boolean; count: number } | null = null;
    if (input.whatsapp) {
      const pageUrl = appUrl(`/c/${org!.slug}/a/${a!.id}`);
      broadcast = await createBroadcast(
        ctx,
        { name: `Announcement: ${input.title}`.slice(0, 120), channel: "whatsapp", body: whatsappText(input, pageUrl).slice(0, 2000), audience: input.audience ?? { statuses: ["member", "regular"] } },
        { imageUrl: imageUrlFor(imageFileId), tx },
      );
      await tx.update(announcements).set({ broadcastId: broadcast.id }).where(eq(announcements.id, a!.id));
    }

    // Tell the team.
    if (input.teamAudience !== "none") {
      const team = await tx
        .select({ userId: organizationMemberships.userId, roleKey: roles.systemKey, isOwner: roles.isOwner })
        .from(organizationMemberships)
        .innerJoin(roles, eq(roles.id, organizationMemberships.roleId))
        .where(and(eq(organizationMemberships.organizationId, ctx.orgId), eq(organizationMemberships.status, "active")));
      for (const m of team) {
        if (m.userId === ctx.userId) continue;
        if (input.teamAudience === "leaders" && !isLeaderRole(m.roleKey, m.isOwner)) continue;
        await notify(tx, ctx.orgId, {
          userId: m.userId,
          type: "announcement",
          title: `${input.important ? "Important: " : ""}${input.title}`,
          body: input.body.slice(0, 140),
          href: `/announcements#a-${a!.id}`,
        });
      }
    }
    await tx.insert(announcementReads).values({ organizationId: ctx.orgId, announcementId: a!.id, userId: ctx.userId }).onConflictDoNothing();
    await audit(tx, ctx, {
      action: "announcement.created",
      summary: `Posted announcement “${input.title}”${broadcast ? ` and sent it to ${broadcast.count} ${broadcast.count === 1 ? "person" : "people"} on WhatsApp` : ""}`,
      resourceType: "announcement",
      resourceId: a!.id,
    });
    return { id: a!.id, broadcast };
  });
}

/** The announcements feed for this team member, pinned first, newest next. Marks what they see as read. */
export async function listAnnouncements(ctx: OrgContext, limit = 30) {
  return ctx.run(async (tx) => {
    const v = await viewer(tx, ctx);
    const team = await tx.$count(organizationMemberships, and(eq(organizationMemberships.organizationId, ctx.orgId), eq(organizationMemberships.status, "active")));
    const rows = await tx
      .select({
        id: announcements.id,
        title: announcements.title,
        body: announcements.body,
        imageFileId: announcements.imageFileId,
        linkUrl: announcements.linkUrl,
        linkLabel: announcements.linkLabel,
        teamAudience: announcements.teamAudience,
        important: announcements.important,
        pinned: announcements.pinned,
        isPublic: announcements.isPublic,
        broadcastId: announcements.broadcastId,
        createdAt: announcements.createdAt,
        authorName: users.name,
        read: sql<boolean>`exists (select 1 from ${announcementReads} r where r.announcement_id = ${q(announcements.id)} and r.user_id = ${ctx.userId})`,
        readCount: sql<number>`(select count(*)::int from ${announcementReads} r where r.announcement_id = ${q(announcements.id)})`,
        sent: sql<number>`(select count(*)::int from ${messages} m where m.broadcast_id = ${q(announcements.broadcastId)} and m.status in ('sent', 'delivered', 'read'))`,
        failed: sql<number>`(select count(*)::int from ${messages} m where m.broadcast_id = ${q(announcements.broadcastId)} and m.status = 'failed')`,
        recipients: sql<number | null>`(select b.total_count from ${broadcasts} b where b.id = ${q(announcements.broadcastId)})`,
      })
      .from(announcements)
      .leftJoin(users, eq(users.id, announcements.createdById))
      .where(and(eq(announcements.organizationId, ctx.orgId), isNull(announcements.deletedAt), visibleTo(v)))
      .orderBy(desc(announcements.pinned), desc(announcements.createdAt))
      .limit(limit);
    const unread = rows.filter((r) => !r.read).map((r) => r.id);
    if (unread.length) {
      await tx
        .insert(announcementReads)
        .values(unread.map((id) => ({ organizationId: ctx.orgId, announcementId: id, userId: ctx.userId })))
        .onConflictDoNothing();
    }
    return { items: rows.map((r) => ({ ...r, imageUrl: r.imageFileId ? `/api/files/${r.imageFileId}` : null })), manager: v.manager, team };
  });
}

/** How many announcements this person hasn't opened yet (for the menu badge). */
export async function unreadAnnouncements(ctx: OrgContext) {
  return ctx.run(async (tx) => {
    const v = await viewer(tx, ctx);
    return tx.$count(
      announcements,
      and(
        eq(announcements.organizationId, ctx.orgId),
        isNull(announcements.deletedAt),
        visibleTo(v),
        sql`${announcements.createdAt} > now() - interval '60 days'`,
        sql`not exists (select 1 from ${announcementReads} r where r.announcement_id = ${q(announcements.id)} and r.user_id = ${ctx.userId})`,
      ),
    );
  });
}

export async function setPinned(ctx: OrgContext, id: string, pinned: boolean) {
  ctx.require("announcements.manage");
  if (!z.uuid().safeParse(id).success) throw new NotFoundError("We couldn't find that announcement.");
  await ctx.run(async (tx) => {
    if (pinned) await tx.update(announcements).set({ pinned: false }).where(and(eq(announcements.organizationId, ctx.orgId), eq(announcements.pinned, true)));
    const r = await tx.update(announcements).set({ pinned }).where(and(eq(announcements.id, id), eq(announcements.organizationId, ctx.orgId))).returning({ id: announcements.id });
    if (!r.length) throw new NotFoundError("We couldn't find that announcement.");
  });
}

/** Removes it from the team's feed and takes down its public page. Messages already sent stay sent. */
export async function deleteAnnouncement(ctx: OrgContext, id: string) {
  ctx.require("announcements.manage");
  if (!z.uuid().safeParse(id).success) throw new NotFoundError("We couldn't find that announcement.");
  await ctx.run(async (tx) => {
    const [a] = await tx
      .update(announcements)
      .set({ deletedAt: new Date(), isPublic: false, pinned: false })
      .where(and(eq(announcements.id, id), eq(announcements.organizationId, ctx.orgId), isNull(announcements.deletedAt)))
      .returning({ title: announcements.title });
    if (!a) throw new NotFoundError("We couldn't find that announcement.");
    await audit(tx, ctx, { action: "announcement.deleted", summary: `Removed announcement “${a.title}”`, resourceType: "announcement", resourceId: id });
  });
}

/** A public announcement (one sent to members), for its page on the church's public site. */
export async function publicAnnouncement(tx: Tx, orgId: string, id: string) {
  if (!z.uuid().safeParse(id).success) return null;
  const [a] = await tx
    .select({
      id: announcements.id,
      title: announcements.title,
      body: announcements.body,
      imageFileId: announcements.imageFileId,
      linkUrl: announcements.linkUrl,
      linkLabel: announcements.linkLabel,
      createdAt: announcements.createdAt,
    })
    .from(announcements)
    .where(and(eq(announcements.id, id), eq(announcements.organizationId, orgId), eq(announcements.isPublic, true), isNull(announcements.deletedAt)))
    .limit(1);
  return a ?? null;
}
