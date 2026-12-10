import "server-only";
import { randomBytes } from "node:crypto";
import { and, asc, count, eq, gt, gte, inArray, isNull, lte, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { addDays, weekdayOf } from "@/lib/dates";
import { systemCtx, type Ctx } from "@/server/authz/context";
import { runInTenant, type Tx } from "@/server/db";
import {
  organizations,
  people,
  serveAssignments,
  serveBlockouts,
  servePositions,
  serveTeamMembers,
  serveTeams,
  servicePlanItems,
  services,
  users,
} from "@/server/db/schema";
import { appUrl } from "@/server/email";
import { ForbiddenError, NotFoundError, ValidationError } from "@/server/errors";
import { audit } from "./audit";
import { churchCalendar } from "./calendar";
import { sendMessage } from "./messaging";
import { notify } from "./notifications";
import { displayName } from "./people";

/**
 * Volunteer rotas and orders of service. Teams have positions to fill each service; a scheduler asks
 * someone to serve, they accept or decline through a private link, and get a reminder two days before.
 * Anyone with `serving.manage` schedules every team; a team's leader schedules their own team.
 */

const uuid = z.uuid();
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a date");
const optional = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => v || null)
    .nullish();

export const PLAN_KINDS = ["song", "prayer", "reading", "sermon", "announcements", "offering", "other"] as const;
export const PLAN_KIND_LABELS: Record<(typeof PLAN_KINDS)[number], string> = {
  song: "Song",
  prayer: "Prayer",
  reading: "Bible reading",
  sermon: "Sermon",
  announcements: "Announcements",
  offering: "Offering",
  other: "Other",
};
/** How many days before the service the reminder goes. */
export const REMINDER_DAYS = 2;

/** "Sunday 14 December" for a YYYY-MM-DD date. */
export const longDate = (date: string, locale = "en-GB") => new Intl.DateTimeFormat(locale, { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${date}T12:00:00Z`));
const at = (time: string | null) => (time ? `, ${time}` : "");

function requireView(ctx: Ctx) {
  if (!ctx.can("serving.view") && !ctx.can("serving.manage")) throw new ForbiddenError();
}

async function loadTeam(tx: Tx, orgId: string, teamId: string) {
  if (!uuid.safeParse(teamId).success) throw new NotFoundError("We couldn't find that team.");
  const [team] = await tx
    .select()
    .from(serveTeams)
    .where(and(eq(serveTeams.id, teamId), eq(serveTeams.organizationId, orgId)))
    .limit(1);
  if (!team) throw new NotFoundError("We couldn't find that team.");
  return team;
}

/** Managers schedule every team; a team leader schedules their own. */
const canSchedule = (ctx: Ctx, team: { leaderId: string | null }) => ctx.can("serving.manage") || (ctx.can("serving.view") && !!ctx.userId && team.leaderId === ctx.userId);
function requireSchedule(ctx: Ctx, team: { leaderId: string | null }) {
  if (!canSchedule(ctx, team)) throw new ForbiddenError();
}

async function loadService(tx: Tx, orgId: string, serviceId: string, date: string) {
  if (!uuid.safeParse(serviceId).success || !isoDate.safeParse(date).success) throw new NotFoundError("We couldn't find that service.");
  const [svc] = await tx
    .select()
    .from(services)
    .where(and(eq(services.id, serviceId), eq(services.organizationId, orgId)))
    .limit(1);
  if (!svc) throw new NotFoundError("We couldn't find that service.");
  if (weekdayOf(date) !== svc.weekday) throw new NotFoundError(`${svc.name} isn't held on that day.`);
  return svc;
}

/* ─────────────────────────── Teams, positions and members ─────────────────────────── */

export async function listTeams(ctx: Ctx, opts: { includeInactive?: boolean } = {}) {
  requireView(ctx);
  return ctx.run(async (tx) => {
    const teams = await tx
      .select({ team: serveTeams, leaderName: users.name })
      .from(serveTeams)
      .leftJoin(users, eq(users.id, serveTeams.leaderId))
      .where(and(eq(serveTeams.organizationId, ctx.orgId), opts.includeInactive ? undefined : eq(serveTeams.isActive, true)))
      .orderBy(asc(serveTeams.position), asc(serveTeams.name));
    if (!teams.length) return [];
    const ids = teams.map((t) => t.team.id);
    const positions = await tx.select().from(servePositions).where(inArray(servePositions.teamId, ids)).orderBy(asc(servePositions.position), asc(servePositions.createdAt));
    const members = await tx
      .select({ teamId: serveTeamMembers.teamId, id: people.id, firstName: people.firstName, lastName: people.lastName, preferredName: people.preferredName, phone: people.phone })
      .from(serveTeamMembers)
      .innerJoin(people, eq(people.id, serveTeamMembers.personId))
      .where(and(inArray(serveTeamMembers.teamId, ids), isNull(people.deletedAt)))
      .orderBy(asc(people.firstName), asc(people.lastName));
    return teams.map(({ team, leaderName }) => ({
      ...team,
      leaderName,
      canSchedule: canSchedule(ctx, team),
      positions: positions.filter((p) => p.teamId === team.id),
      members: members.filter((m) => m.teamId === team.id).map((m) => ({ id: m.id, name: displayName(m), phone: m.phone })),
    }));
  });
}

const teamInput = z.object({
  name: z.string().trim().min(2, "Name the team").max(60),
  description: optional(300),
  leaderId: z.uuid().nullish().or(z.literal("").transform(() => null)),
  isActive: z.boolean().default(true),
});

export async function saveTeam(ctx: Ctx, id: string | null, raw: z.input<typeof teamInput>) {
  ctx.require("serving.manage");
  const input = teamInput.parse(raw);
  return ctx.run(async (tx) => {
    const [dupe] = await tx
      .select({ id: serveTeams.id })
      .from(serveTeams)
      .where(and(eq(serveTeams.organizationId, ctx.orgId), sql`lower(${serveTeams.name}) = lower(${input.name})`))
      .limit(1);
    if (dupe && dupe.id !== id) throw new ValidationError("There's already a team with that name.", { name: ["Already exists"] });
    if (input.leaderId) {
      const [u] = await tx.select({ id: users.id }).from(users).where(eq(users.id, input.leaderId)).limit(1);
      if (!u) throw new ValidationError("Choose a leader from your team.", { leaderId: ["Not found"] });
    }
    if (id) {
      await loadTeam(tx, ctx.orgId, id);
      await tx
        .update(serveTeams)
        .set({ ...input, updatedAt: new Date() })
        .where(eq(serveTeams.id, id));
      return id;
    }
    const [{ n }] = (await tx.select({ n: count() }).from(serveTeams).where(eq(serveTeams.organizationId, ctx.orgId))) as [{ n: number }];
    const [t] = await tx
      .insert(serveTeams)
      .values({ ...input, organizationId: ctx.orgId, position: n })
      .returning({ id: serveTeams.id });
    await audit(tx, ctx, { action: "serving.team_created", summary: `Added the serving team "${input.name}"`, resourceType: "serve_team", resourceId: t!.id });
    return t!.id;
  });
}

const positionInput = z.object({
  name: z.string().trim().min(2, "Name the position").max(60),
  needed: z.coerce.number().int("Whole numbers only").min(1, "At least 1").max(50, "Up to 50"),
});

export async function savePosition(ctx: Ctx, teamId: string, id: string | null, raw: z.input<typeof positionInput>) {
  const input = positionInput.parse(raw);
  return ctx.run(async (tx) => {
    const team = await loadTeam(tx, ctx.orgId, teamId);
    requireSchedule(ctx, team);
    if (id) {
      const [p] = await tx
        .update(servePositions)
        .set(input)
        .where(and(eq(servePositions.id, id), eq(servePositions.teamId, team.id)))
        .returning({ id: servePositions.id });
      if (!p) throw new NotFoundError("We couldn't find that position.");
      return p.id;
    }
    const [{ n }] = (await tx.select({ n: count() }).from(servePositions).where(eq(servePositions.teamId, team.id))) as [{ n: number }];
    const [p] = await tx
      .insert(servePositions)
      .values({ ...input, organizationId: ctx.orgId, teamId: team.id, position: n })
      .returning({ id: servePositions.id });
    return p!.id;
  });
}

/** Removes a position and everyone scheduled in it. */
export async function deletePosition(ctx: Ctx, id: string) {
  if (!uuid.safeParse(id).success) throw new NotFoundError("We couldn't find that position.");
  await ctx.run(async (tx) => {
    const [p] = await tx
      .select({ teamId: servePositions.teamId })
      .from(servePositions)
      .where(and(eq(servePositions.id, id), eq(servePositions.organizationId, ctx.orgId)))
      .limit(1);
    if (!p) throw new NotFoundError("We couldn't find that position.");
    requireSchedule(ctx, await loadTeam(tx, ctx.orgId, p.teamId));
    await tx.delete(servePositions).where(eq(servePositions.id, id));
  });
}

export async function addTeamMembers(ctx: Ctx, teamId: string, personIds: string[]) {
  // Choosing people means picking them from the directory (the person picker needs it too);
  // without this a team leader could probe any person id in the church.
  ctx.require("people.view");
  const ids = [...new Set(personIds)].filter((p) => uuid.safeParse(p).success);
  if (!ids.length) throw new ValidationError("Choose someone to add.");
  return ctx.run(async (tx) => {
    const team = await loadTeam(tx, ctx.orgId, teamId);
    requireSchedule(ctx, team);
    const found = await tx
      .select({ id: people.id })
      .from(people)
      .where(and(inArray(people.id, ids), eq(people.organizationId, ctx.orgId), isNull(people.deletedAt)));
    if (!found.length) throw new NotFoundError("We couldn't find that person.");
    await tx
      .insert(serveTeamMembers)
      .values(found.map((p) => ({ organizationId: ctx.orgId, teamId: team.id, personId: p.id })))
      .onConflictDoNothing();
    return found.length;
  });
}

/** Takes someone off a team; their future requests for that team are withdrawn. */
export async function removeTeamMember(ctx: Ctx, teamId: string, personId: string) {
  if (!uuid.safeParse(personId).success) throw new NotFoundError("We couldn't find that person.");
  await ctx.run(async (tx) => {
    const team = await loadTeam(tx, ctx.orgId, teamId);
    requireSchedule(ctx, team);
    await tx.delete(serveTeamMembers).where(and(eq(serveTeamMembers.teamId, team.id), eq(serveTeamMembers.personId, personId)));
    const { today } = await churchCalendar(tx, ctx.orgId);
    const positionIds = tx.select({ id: servePositions.id }).from(servePositions).where(eq(servePositions.teamId, team.id));
    await tx
      .delete(serveAssignments)
      .where(and(eq(serveAssignments.personId, personId), inArray(serveAssignments.positionId, positionIds), gte(serveAssignments.date, today)));
  });
}

/* ─────────────────────────── The rota ─────────────────────────── */

/** Every active service date in the coming weeks, with how full each rota is. */
export async function upcomingRotas(ctx: Ctx, weeks = 8) {
  requireView(ctx);
  return ctx.run(async (tx) => {
    const { today } = await churchCalendar(tx, ctx.orgId);
    const until = addDays(today, weeks * 7 - 1);
    const svcs = await tx
      .select()
      .from(services)
      .where(and(eq(services.organizationId, ctx.orgId), eq(services.isActive, true)))
      .orderBy(asc(services.weekday), asc(services.time));
    const [needed] = await tx
      .select({ n: sql<number>`coalesce(sum(${servePositions.needed}), 0)::int` })
      .from(servePositions)
      .innerJoin(serveTeams, eq(serveTeams.id, servePositions.teamId))
      .where(and(eq(servePositions.organizationId, ctx.orgId), eq(serveTeams.isActive, true)));
    const counts = await tx
      .select({ serviceId: serveAssignments.serviceId, date: serveAssignments.date, status: serveAssignments.status, n: count() })
      .from(serveAssignments)
      .where(and(eq(serveAssignments.organizationId, ctx.orgId), gte(serveAssignments.date, today), lte(serveAssignments.date, until)))
      .groupBy(serveAssignments.serviceId, serveAssignments.date, serveAssignments.status);
    const planned = await tx
      .select({ serviceId: servicePlanItems.serviceId, date: servicePlanItems.date, n: count() })
      .from(servicePlanItems)
      .where(and(eq(servicePlanItems.organizationId, ctx.orgId), gte(servicePlanItems.date, today), lte(servicePlanItems.date, until)))
      .groupBy(servicePlanItems.serviceId, servicePlanItems.date);
    const rows: { date: string; serviceId: string; serviceName: string; time: string | null; needed: number; accepted: number; pending: number; declined: number; planItems: number }[] = [];
    for (let d = today; d <= until; d = addDays(d, 1)) {
      for (const s of svcs.filter((x) => x.weekday === weekdayOf(d))) {
        const c = (status: string) => counts.find((x) => x.serviceId === s.id && x.date === d && x.status === status)?.n ?? 0;
        rows.push({
          date: d,
          serviceId: s.id,
          serviceName: s.name,
          time: s.time,
          needed: needed?.n ?? 0,
          accepted: c("accepted"),
          pending: c("pending"),
          declined: c("declined"),
          planItems: planned.find((x) => x.serviceId === s.id && x.date === d)?.n ?? 0,
        });
      }
    }
    return rows;
  });
}

/** One service on one date: every team's positions with who's asked, who's free, and the order of service. */
export async function rotaFor(ctx: Ctx, serviceId: string, date: string) {
  requireView(ctx);
  return ctx.run(async (tx) => {
    const svc = await loadService(tx, ctx.orgId, serviceId, date);
    const teams = await tx
      .select()
      .from(serveTeams)
      .where(and(eq(serveTeams.organizationId, ctx.orgId), eq(serveTeams.isActive, true)))
      .orderBy(asc(serveTeams.position), asc(serveTeams.name));
    const ids = teams.map((t) => t.id);
    const positions = ids.length ? await tx.select().from(servePositions).where(inArray(servePositions.teamId, ids)).orderBy(asc(servePositions.position), asc(servePositions.createdAt)) : [];
    const members = ids.length
      ? await tx
          .select({ teamId: serveTeamMembers.teamId, id: people.id, firstName: people.firstName, lastName: people.lastName, preferredName: people.preferredName })
          .from(serveTeamMembers)
          .innerJoin(people, eq(people.id, serveTeamMembers.personId))
          .where(and(inArray(serveTeamMembers.teamId, ids), isNull(people.deletedAt)))
          .orderBy(asc(people.firstName))
      : [];
    // Everyone serving anywhere that day (any service), to flag double-booking.
    const sameDay = await tx
      .select({
        id: serveAssignments.id,
        serviceId: serveAssignments.serviceId,
        positionId: serveAssignments.positionId,
        personId: serveAssignments.personId,
        status: serveAssignments.status,
        reply: serveAssignments.reply,
        firstName: people.firstName,
        lastName: people.lastName,
        preferredName: people.preferredName,
      })
      .from(serveAssignments)
      .innerJoin(people, eq(people.id, serveAssignments.personId))
      .where(and(eq(serveAssignments.organizationId, ctx.orgId), eq(serveAssignments.date, date)))
      .orderBy(asc(serveAssignments.createdAt));
    const memberIds = [...new Set(members.map((m) => m.id))];
    const away = memberIds.length
      ? await tx
          .select({ personId: serveBlockouts.personId, reason: serveBlockouts.reason })
          .from(serveBlockouts)
          .where(and(inArray(serveBlockouts.personId, memberIds), lte(serveBlockouts.startsOn, date), gte(serveBlockouts.endsOn, date)))
      : [];
    const items = await tx
      .select()
      .from(servicePlanItems)
      .where(and(eq(servicePlanItems.serviceId, svc.id), eq(servicePlanItems.date, date)))
      .orderBy(asc(servicePlanItems.position), asc(servicePlanItems.createdAt));
    const busy = (personId: string) => sameDay.filter((a) => a.personId === personId && a.status !== "declined");
    return {
      service: svc,
      date,
      canManage: ctx.can("serving.manage"),
      teams: teams.map((team) => ({
        id: team.id,
        name: team.name,
        canSchedule: canSchedule(ctx, team),
        positions: positions
          .filter((p) => p.teamId === team.id)
          .map((p) => ({
            id: p.id,
            name: p.name,
            needed: p.needed,
            assigned: sameDay.filter((a) => a.positionId === p.id && a.serviceId === svc.id).map((a) => ({ id: a.id, personId: a.personId, name: displayName(a), status: a.status, reply: a.reply })),
          })),
        members: members
          .filter((m) => m.teamId === team.id)
          .map((m) => {
            const blocked = away.find((b) => b.personId === m.id);
            const serving = busy(m.id);
            return {
              id: m.id,
              name: displayName(m),
              away: blocked ? blocked.reason || "Away" : null,
              serving: serving.length ? (serving.some((s) => s.serviceId === svc.id) ? "Already serving at this service" : "Serving at another service that day") : null,
            };
          }),
      })),
      items,
    };
  });
}

const assignInput = z.object({ serviceId: z.uuid(), date: isoDate, positionId: z.uuid("Choose a position"), personId: z.uuid("Choose someone") });

/** Asks someone to serve. Returns whether the request reached them, and why not if it didn't. */
export async function assign(ctx: Ctx, raw: z.input<typeof assignInput>) {
  const input = assignInput.parse(raw);
  const made = await ctx.run(async (tx) => {
    const svc = await loadService(tx, ctx.orgId, input.serviceId, input.date);
    const { today } = await churchCalendar(tx, ctx.orgId);
    if (input.date < today) throw new ValidationError("That service has already happened.");
    const [pos] = await tx
      .select({ id: servePositions.id, name: servePositions.name, teamId: servePositions.teamId })
      .from(servePositions)
      .where(and(eq(servePositions.id, input.positionId), eq(servePositions.organizationId, ctx.orgId)))
      .limit(1);
    if (!pos) throw new NotFoundError("We couldn't find that position.");
    const team = await loadTeam(tx, ctx.orgId, pos.teamId);
    requireSchedule(ctx, team);
    const [member] = await tx
      .select({ id: people.id, firstName: people.firstName, lastName: people.lastName, preferredName: people.preferredName, phone: people.phone, email: people.email })
      .from(serveTeamMembers)
      .innerJoin(people, eq(people.id, serveTeamMembers.personId))
      .where(and(eq(serveTeamMembers.teamId, team.id), eq(serveTeamMembers.personId, input.personId), isNull(people.deletedAt)))
      .limit(1);
    if (!member) throw new ValidationError(`Add them to ${team.name} first.`);
    const [blocked] = await tx
      .select({ reason: serveBlockouts.reason })
      .from(serveBlockouts)
      .where(and(eq(serveBlockouts.personId, member.id), lte(serveBlockouts.startsOn, input.date), gte(serveBlockouts.endsOn, input.date)))
      .limit(1);
    if (blocked) throw new ValidationError(`${displayName(member)} is away that day${blocked.reason ? ` (${blocked.reason})` : ""}.`);
    const [clash] = await tx
      .select({ id: serveAssignments.id })
      .from(serveAssignments)
      .where(and(eq(serveAssignments.personId, member.id), eq(serveAssignments.serviceId, svc.id), eq(serveAssignments.date, input.date), ne(serveAssignments.status, "declined")))
      .limit(1);
    if (clash) throw new ValidationError(`${displayName(member)} is already serving at this service.`);
    const token = randomBytes(18).toString("base64url");
    const [a] = await tx
      .insert(serveAssignments)
      .values({ organizationId: ctx.orgId, serviceId: svc.id, date: input.date, positionId: pos.id, personId: member.id, token, assignedById: ctx.userId })
      .onConflictDoUpdate({
        target: [serveAssignments.serviceId, serveAssignments.date, serveAssignments.positionId, serveAssignments.personId],
        set: { status: "pending", token, reply: null, respondedAt: null, remindedAt: null, assignedById: ctx.userId },
      })
      .returning({ id: serveAssignments.id });
    const [org] = await tx.select({ slug: organizations.slug, name: organizations.name }).from(organizations).where(eq(organizations.id, ctx.orgId)).limit(1);
    return { id: a!.id, token, member, team, pos, svc, org: org! };
  });
  const link = appUrl(`/c/${made.org.slug}/serve/${made.token}`);
  const body = `Hi {{first_name}}, can you serve as ${made.pos.name} (${made.team.name}) at ${made.svc.name} on ${longDate(input.date)}${at(made.svc.time)}? Please let us know: ${link}`;
  const sent = await requestMessage(ctx.orgId, made.member, body, `Can you serve on ${longDate(input.date)}?`);
  return { id: made.id, name: displayName(made.member), ...sent };
}

/** Sends a rota message by WhatsApp (or SMS, if that's how they can be reached), else by email. */
async function requestMessage(orgId: string, person: { id: string; phone: string | null; email: string | null }, body: string, subject: string) {
  const channel = person.phone ? "whatsapp" : person.email ? "email" : null;
  if (!channel) return { sent: false, reason: "They have no phone number or email in KOIN." };
  try {
    const m = await sendMessage(systemCtx(orgId), { personId: person.id, channel, body, subject });
    return m.status === "not_sent" ? { sent: false, reason: m.statusReason ?? "The message couldn't be sent." } : { sent: true, reason: null };
  } catch (e) {
    return { sent: false, reason: e instanceof Error ? e.message : "The message couldn't be sent." };
  }
}

export async function unassign(ctx: Ctx, id: string) {
  if (!uuid.safeParse(id).success) throw new NotFoundError("We couldn't find that.");
  await ctx.run(async (tx) => {
    const [a] = await tx
      .select({ teamId: servePositions.teamId })
      .from(serveAssignments)
      .innerJoin(servePositions, eq(servePositions.id, serveAssignments.positionId))
      .where(and(eq(serveAssignments.id, id), eq(serveAssignments.organizationId, ctx.orgId)))
      .limit(1);
    if (!a) throw new NotFoundError("We couldn't find that.");
    requireSchedule(ctx, await loadTeam(tx, ctx.orgId, a.teamId));
    await tx.delete(serveAssignments).where(eq(serveAssignments.id, id));
  });
}

/* ─────────────────────────── The volunteer's answer (public link) ─────────────────────────── */

const tokenOk = (t: string) => /^[A-Za-z0-9_-]{20,40}$/.test(t);

async function byToken(tx: Tx, token: string) {
  const [row] = await tx
    .select({
      a: serveAssignments,
      positionName: servePositions.name,
      teamName: serveTeams.name,
      leaderId: serveTeams.leaderId,
      serviceName: services.name,
      time: services.time,
      firstName: people.firstName,
      lastName: people.lastName,
      preferredName: people.preferredName,
      churchName: organizations.name,
    })
    .from(serveAssignments)
    .innerJoin(servePositions, eq(servePositions.id, serveAssignments.positionId))
    .innerJoin(serveTeams, eq(serveTeams.id, servePositions.teamId))
    .innerJoin(services, eq(services.id, serveAssignments.serviceId))
    .innerJoin(people, eq(people.id, serveAssignments.personId))
    .innerJoin(organizations, eq(organizations.id, serveAssignments.organizationId))
    .where(eq(serveAssignments.token, token))
    .limit(1);
  return row ?? null;
}

/** What the volunteer sees on their link. The church comes from the URL and must match. */
export async function requestByToken(orgId: string, token: string) {
  if (!tokenOk(token)) return null;
  return runInTenant(orgId, null, async (tx) => {
    const r = await byToken(tx, token);
    if (!r || r.a.organizationId !== orgId) return null;
    const { today } = await churchCalendar(tx, orgId);
    const blockouts = await tx
      .select({ id: serveBlockouts.id, startsOn: serveBlockouts.startsOn, endsOn: serveBlockouts.endsOn, reason: serveBlockouts.reason })
      .from(serveBlockouts)
      .where(and(eq(serveBlockouts.personId, r.a.personId), gte(serveBlockouts.endsOn, today)))
      .orderBy(asc(serveBlockouts.startsOn));
    return {
      name: r.preferredName || r.firstName,
      position: r.positionName,
      team: r.teamName,
      service: r.serviceName,
      time: r.time,
      date: r.a.date,
      past: r.a.date < today,
      status: r.a.status as "pending" | "accepted" | "declined",
      reply: r.a.reply,
      churchName: r.churchName,
      blockouts,
    };
  });
}

export async function respond(orgId: string, token: string, answer: "accept" | "decline", rawReply?: string) {
  if (!tokenOk(token)) throw new NotFoundError("This link isn't valid any more.");
  const reply = (rawReply ?? "").trim().slice(0, 300) || null;
  await runInTenant(orgId, null, async (tx) => {
    const r = await byToken(tx, token);
    if (!r || r.a.organizationId !== orgId) throw new NotFoundError("This link isn't valid any more.");
    const { today } = await churchCalendar(tx, orgId);
    if (r.a.date < today) throw new ValidationError("That service has already happened.");
    const status = answer === "accept" ? "accepted" : "declined";
    if (r.a.status === status && r.a.reply === reply) return;
    await tx.update(serveAssignments).set({ status, reply, respondedAt: new Date() }).where(eq(serveAssignments.id, r.a.id));
    if (status === "declined") {
      const who = displayName(r);
      const href = `/serving/${r.a.serviceId}/${r.a.date}`;
      for (const userId of new Set([r.leaderId, r.a.assignedById].filter((x): x is string => !!x))) {
        await notify(tx, orgId, {
          userId,
          type: "serving.declined",
          title: `${who} can't serve as ${r.positionName} on ${longDate(r.a.date)}`,
          body: reply ? `“${reply}”. Ask someone else from ${r.teamName}.` : `Ask someone else from ${r.teamName}.`,
          href,
        });
      }
    }
  });
}

const blockoutInput = z
  .object({ startsOn: isoDate, endsOn: isoDate, reason: optional(120) })
  .refine((v) => v.endsOn >= v.startsOn, { path: ["endsOn"], message: "The last day can't be before the first" })
  .refine((v) => addDays(v.startsOn, 366) >= v.endsOn, { path: ["endsOn"], message: "Up to a year at a time" });

/** The volunteer adds dates they're away, from their link. */
export async function addBlockoutByToken(orgId: string, token: string, raw: z.input<typeof blockoutInput>) {
  if (!tokenOk(token)) throw new NotFoundError("This link isn't valid any more.");
  const input = blockoutInput.parse(raw);
  await runInTenant(orgId, null, async (tx) => {
    const r = await byToken(tx, token);
    if (!r || r.a.organizationId !== orgId) throw new NotFoundError("This link isn't valid any more.");
    await insertBlockout(tx, orgId, r.a.personId, input);
  });
}

async function insertBlockout(tx: Tx, orgId: string, personId: string, input: z.output<typeof blockoutInput>) {
  const { today } = await churchCalendar(tx, orgId);
  if (input.endsOn < today) throw new ValidationError("Those dates have already passed.", { endsOn: ["Already passed"] });
  const [{ n }] = (await tx.select({ n: count() }).from(serveBlockouts).where(and(eq(serveBlockouts.personId, personId), gte(serveBlockouts.endsOn, today)))) as [{ n: number }];
  if (n >= 30) throw new ValidationError("That's a lot of dates away. Please ask the church office to help.");
  await tx.insert(serveBlockouts).values({ organizationId: orgId, personId, ...input });
}

/** A scheduler records dates someone is away. */
export async function addBlockout(ctx: Ctx, personId: string, raw: z.input<typeof blockoutInput>) {
  ctx.require("serving.manage");
  const input = blockoutInput.parse(raw);
  if (!uuid.safeParse(personId).success) throw new NotFoundError("We couldn't find that person.");
  await ctx.run(async (tx) => {
    const [p] = await tx
      .select({ id: people.id })
      .from(people)
      .where(and(eq(people.id, personId), eq(people.organizationId, ctx.orgId)))
      .limit(1);
    if (!p) throw new NotFoundError("We couldn't find that person.");
    await insertBlockout(tx, ctx.orgId, p.id, input);
  });
}

/** Removes a blockout: a scheduler from the profile, or the volunteer from their link. */
export async function removeBlockout(target: { ctx: Ctx } | { orgId: string; token: string }, id: string) {
  if (!uuid.safeParse(id).success) throw new NotFoundError("We couldn't find that.");
  if ("ctx" in target) {
    target.ctx.require("serving.manage");
    await target.ctx.run((tx) => tx.delete(serveBlockouts).where(and(eq(serveBlockouts.id, id), eq(serveBlockouts.organizationId, target.ctx.orgId))));
    return;
  }
  if (!tokenOk(target.token)) throw new NotFoundError("This link isn't valid any more.");
  await runInTenant(target.orgId, null, async (tx) => {
    const r = await byToken(tx, target.token);
    if (!r || r.a.organizationId !== target.orgId) throw new NotFoundError("This link isn't valid any more.");
    await tx.delete(serveBlockouts).where(and(eq(serveBlockouts.id, id), eq(serveBlockouts.personId, r.a.personId)));
  });
}

/** Teams, coming rota dates and dates away, for a person's profile. */
export async function personServing(ctx: Ctx, personId: string) {
  requireView(ctx);
  if (!uuid.safeParse(personId).success) throw new NotFoundError("We couldn't find that person.");
  return ctx.run(async (tx) => {
    const { today } = await churchCalendar(tx, ctx.orgId);
    const teams = await tx
      .select({ id: serveTeams.id, name: serveTeams.name })
      .from(serveTeamMembers)
      .innerJoin(serveTeams, eq(serveTeams.id, serveTeamMembers.teamId))
      .where(and(eq(serveTeamMembers.personId, personId), eq(serveTeamMembers.organizationId, ctx.orgId)))
      .orderBy(asc(serveTeams.name));
    const upcoming = await tx
      .select({
        id: serveAssignments.id,
        date: serveAssignments.date,
        status: serveAssignments.status,
        serviceId: serveAssignments.serviceId,
        serviceName: services.name,
        positionName: servePositions.name,
        teamName: serveTeams.name,
      })
      .from(serveAssignments)
      .innerJoin(services, eq(services.id, serveAssignments.serviceId))
      .innerJoin(servePositions, eq(servePositions.id, serveAssignments.positionId))
      .innerJoin(serveTeams, eq(serveTeams.id, servePositions.teamId))
      .where(and(eq(serveAssignments.personId, personId), eq(serveAssignments.organizationId, ctx.orgId), gte(serveAssignments.date, today)))
      .orderBy(asc(serveAssignments.date))
      .limit(10);
    const away = await tx
      .select({ id: serveBlockouts.id, startsOn: serveBlockouts.startsOn, endsOn: serveBlockouts.endsOn, reason: serveBlockouts.reason })
      .from(serveBlockouts)
      .where(and(eq(serveBlockouts.personId, personId), eq(serveBlockouts.organizationId, ctx.orgId), gte(serveBlockouts.endsOn, today)))
      .orderBy(asc(serveBlockouts.startsOn));
    return { teams, upcoming, away, canManage: ctx.can("serving.manage") };
  });
}

/* ─────────────────────────── Reminders ─────────────────────────── */

/** Two days before, everyone who accepted (or hasn't answered) gets a reminder. Each assignment is reminded once. */
export async function sendServingReminders(ctx: Ctx) {
  const due = await ctx.run(async (tx) => {
    const { today } = await churchCalendar(tx, ctx.orgId);
    const day = addDays(today, REMINDER_DAYS);
    const rows = await tx
      .select({
        id: serveAssignments.id,
        status: serveAssignments.status,
        token: serveAssignments.token,
        date: serveAssignments.date,
        serviceName: services.name,
        time: services.time,
        positionName: servePositions.name,
        personId: people.id,
        phone: people.phone,
        email: people.email,
      })
      .from(serveAssignments)
      .innerJoin(services, eq(services.id, serveAssignments.serviceId))
      .innerJoin(servePositions, eq(servePositions.id, serveAssignments.positionId))
      .innerJoin(people, eq(people.id, serveAssignments.personId))
      .where(
        and(
          eq(serveAssignments.organizationId, ctx.orgId),
          inArray(serveAssignments.status, ["pending", "accepted"]),
          isNull(serveAssignments.remindedAt),
          gt(serveAssignments.date, today),
          lte(serveAssignments.date, day),
          isNull(people.deletedAt),
        ),
      )
      .limit(200);
    if (!rows.length) return [];
    // Claim them first, so a second run never sends twice.
    await tx
      .update(serveAssignments)
      .set({ remindedAt: new Date() })
      .where(inArray(serveAssignments.id, rows.map((r) => r.id)));
    const [org] = await tx.select({ slug: organizations.slug }).from(organizations).where(eq(organizations.id, ctx.orgId)).limit(1);
    return rows.map((r) => ({ ...r, slug: org!.slug }));
  });
  for (const r of due) {
    const when = `${longDate(r.date)}${at(r.time)}`;
    const link = appUrl(`/c/${r.slug}/serve/${r.token}`);
    const body =
      r.status === "accepted"
        ? `Hi {{first_name}}, a reminder that you're serving as ${r.positionName} at ${r.serviceName} on ${when}. Thank you! Can't make it after all? ${link}`
        : `Hi {{first_name}}, you've been asked to serve as ${r.positionName} at ${r.serviceName} on ${when}. Please let us know if you can: ${link}`;
    await requestMessage(ctx.orgId, { id: r.personId, phone: r.phone, email: r.email }, body, `Serving on ${longDate(r.date)}`);
  }
  return due.length;
}

/* ─────────────────────────── Order of service ─────────────────────────── */

const itemInput = z.object({
  kind: z.enum(PLAN_KINDS).catch("other"),
  title: z.string().trim().min(1, "What is it?").max(160),
  minutes: z.preprocess((v) => (v === "" || v === null || v === undefined ? null : v), z.coerce.number().int("Whole minutes").min(0).max(600).nullable()),
  leader: optional(120),
  notes: optional(1000),
});

function requirePlan(ctx: Ctx) {
  ctx.require("serving.manage");
}

export async function savePlanItem(ctx: Ctx, serviceId: string, date: string, id: string | null, raw: z.input<typeof itemInput>) {
  requirePlan(ctx);
  const input = itemInput.parse(raw);
  return ctx.run(async (tx) => {
    const svc = await loadService(tx, ctx.orgId, serviceId, date);
    if (id) {
      if (!uuid.safeParse(id).success) throw new NotFoundError("We couldn't find that item.");
      const [it] = await tx
        .update(servicePlanItems)
        .set(input)
        .where(and(eq(servicePlanItems.id, id), eq(servicePlanItems.serviceId, svc.id), eq(servicePlanItems.date, date)))
        .returning({ id: servicePlanItems.id });
      if (!it) throw new NotFoundError("We couldn't find that item.");
      return it.id;
    }
    const [{ n }] = (await tx
      .select({ n: sql<number>`coalesce(max(${servicePlanItems.position}) + 1, 0)::int` })
      .from(servicePlanItems)
      .where(and(eq(servicePlanItems.serviceId, svc.id), eq(servicePlanItems.date, date)))) as [{ n: number }];
    const [it] = await tx
      .insert(servicePlanItems)
      .values({ ...input, organizationId: ctx.orgId, serviceId: svc.id, date, position: n })
      .returning({ id: servicePlanItems.id });
    return it!.id;
  });
}

export async function deletePlanItem(ctx: Ctx, id: string) {
  requirePlan(ctx);
  if (!uuid.safeParse(id).success) throw new NotFoundError("We couldn't find that item.");
  await ctx.run((tx) => tx.delete(servicePlanItems).where(and(eq(servicePlanItems.id, id), eq(servicePlanItems.organizationId, ctx.orgId))));
}

export async function movePlanItem(ctx: Ctx, id: string, dir: "up" | "down") {
  requirePlan(ctx);
  if (!uuid.safeParse(id).success) throw new NotFoundError("We couldn't find that item.");
  await ctx.run(async (tx) => {
    const [it] = await tx
      .select()
      .from(servicePlanItems)
      .where(and(eq(servicePlanItems.id, id), eq(servicePlanItems.organizationId, ctx.orgId)))
      .limit(1);
    if (!it) throw new NotFoundError("We couldn't find that item.");
    const list = await tx
      .select({ id: servicePlanItems.id })
      .from(servicePlanItems)
      .where(and(eq(servicePlanItems.serviceId, it.serviceId), eq(servicePlanItems.date, it.date)))
      .orderBy(asc(servicePlanItems.position), asc(servicePlanItems.createdAt));
    const i = list.findIndex((x) => x.id === id);
    const j = dir === "up" ? i - 1 : i + 1;
    if (j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j]!, list[i]!];
    for (const [pos, x] of list.entries()) await tx.update(servicePlanItems).set({ position: pos }).where(eq(servicePlanItems.id, x.id));
  });
}

/** Starts this date's order of service from the most recent earlier one for the same service. */
export async function copyPreviousPlan(ctx: Ctx, serviceId: string, date: string) {
  requirePlan(ctx);
  return ctx.run(async (tx) => {
    const svc = await loadService(tx, ctx.orgId, serviceId, date);
    const [existing] = await tx
      .select({ n: count() })
      .from(servicePlanItems)
      .where(and(eq(servicePlanItems.serviceId, svc.id), eq(servicePlanItems.date, date)));
    if (existing!.n > 0) throw new ValidationError("This order of service already has items.");
    const [prev] = await tx
      .select({ date: servicePlanItems.date })
      .from(servicePlanItems)
      .where(and(eq(servicePlanItems.serviceId, svc.id), sql`${servicePlanItems.date} < ${date}`))
      .orderBy(sql`${servicePlanItems.date} desc`)
      .limit(1);
    if (!prev) throw new ValidationError(`There's no earlier order of service for ${svc.name} to copy.`);
    const items = await tx
      .select()
      .from(servicePlanItems)
      .where(and(eq(servicePlanItems.serviceId, svc.id), eq(servicePlanItems.date, prev.date)))
      .orderBy(asc(servicePlanItems.position));
    await tx.insert(servicePlanItems).values(
      items.map((it, i) => ({ organizationId: ctx.orgId, serviceId: svc.id, date, position: i, kind: it.kind, title: it.title, minutes: it.minutes, leader: it.leader, notes: it.notes })),
    );
    return { from: prev.date, count: items.length };
  });
}
