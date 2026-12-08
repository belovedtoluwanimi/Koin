import "server-only";
import { and, asc, desc, eq, gte, inArray, isNull, lt, ne, notInArray, sql } from "drizzle-orm";
import { z } from "zod";
import { systemCtx } from "@/server/authz/context";
import { runInTenant } from "@/server/db";
import {
  announcements,
  donations,
  eventRegistrations,
  funds,
  groupMembers,
  groups,
  householdMembers,
  households,
  memberChangeRequests,
  people,
  prayerRequests,
  users,
  type MemberChange,
} from "@/server/db/schema";
import { NotFoundError, ValidationError } from "@/server/errors";
import { churchCalendar } from "@/server/services/calendar";
import { cancelMemberRegistration, listPublicEvents, registerMember } from "@/server/services/events";
import { CHANGE_LABELS } from "@/server/services/member-changes";
import { notify, teamWithPermission } from "@/server/services/notifications";
import { displayName } from "@/server/services/people";
import { createPrayer } from "@/server/services/prayer";
import type { Member } from "./auth";

/**
 * Everything the member app reads or changes. Every query is scoped to the signed-in member's own church
 * (row-level security) AND to their own person record; nothing here takes a person id from the browser.
 */

const run = <T>(m: Member, fn: Parameters<typeof runInTenant<T>>[2]) => runInTenant(m.orgId, null, fn);

/** Announcements the church sent to members (those have a public page). */
export async function memberAnnouncements(m: Member, limit = 20) {
  return run(m, (tx) =>
    tx
      .select({ id: announcements.id, title: announcements.title, body: announcements.body, imageFileId: announcements.imageFileId, linkUrl: announcements.linkUrl, linkLabel: announcements.linkLabel, pinned: announcements.pinned, createdAt: announcements.createdAt })
      .from(announcements)
      .where(and(eq(announcements.organizationId, m.orgId), eq(announcements.isPublic, true), isNull(announcements.deletedAt)))
      .orderBy(desc(announcements.pinned), desc(announcements.createdAt))
      .limit(limit),
  );
}

export async function memberAnnouncement(m: Member, id: string) {
  if (!z.uuid().safeParse(id).success) return null;
  const [a] = await run(m, (tx) =>
    tx
      .select()
      .from(announcements)
      .where(and(eq(announcements.id, id), eq(announcements.organizationId, m.orgId), eq(announcements.isPublic, true), isNull(announcements.deletedAt)))
      .limit(1),
  );
  return a ?? null;
}

/** Upcoming public events, with whether this member is registered. */
export async function memberEvents(m: Member) {
  const list = await listPublicEvents(systemCtx(m.orgId));
  if (!list.length) return [];
  const mine = await run(m, (tx) =>
    tx
      .select({ eventId: eventRegistrations.eventId, guests: eventRegistrations.guests, status: eventRegistrations.status, ticketCode: eventRegistrations.ticketCode })
      .from(eventRegistrations)
      .where(and(eq(eventRegistrations.personId, m.personId), inArray(eventRegistrations.eventId, list.map((e) => e.id)), ne(eventRegistrations.status, "cancelled"))),
  );
  return list.map((e) => {
    const r = mine.find((x) => x.eventId === e.id);
    return { ...e, registered: !!r, status: r?.status ?? null, ticketCode: r?.ticketCode ?? null, guests: r?.guests ?? 0, full: e.capacity !== null && e.places >= e.capacity };
  });
}

export const registerForEvent = (m: Member, eventId: string, guests: number) => registerMember(m.orgId, eventId, m.personId, guests);
export const cancelEvent = (m: Member, eventId: string) => cancelMemberRegistration(m.orgId, eventId, m.personId);

/** The groups they belong to, with when and where they meet. */
export async function memberGroups(m: Member) {
  return run(m, (tx) =>
    tx
      .select({ id: groups.id, name: groups.name, kind: groups.kind, description: groups.description, meetingDay: groups.meetingDay, meetingTime: groups.meetingTime, location: groups.location, leaderName: users.name })
      .from(groupMembers)
      .innerJoin(groups, eq(groups.id, groupMembers.groupId))
      .leftJoin(users, eq(users.id, groups.leaderId))
      .where(and(eq(groupMembers.personId, m.personId), eq(groupMembers.organizationId, m.orgId), isNull(groups.deletedAt), eq(groups.isActive, true)))
      .orderBy(asc(groups.name)),
  );
}

/* ─────────────────────────── Profile and household ─────────────────────────── */

/** The fields a member may ask to change, with their labels. */
export const EDITABLE = { preferredName: "Preferred name", phone: "Phone", email: "Email", address: "Address", city: "City", householdAddress: "Household address" } as const;
type Field = keyof typeof EDITABLE;

export async function memberProfile(m: Member) {
  return run(m, async (tx) => {
    const [p] = await tx
      .select({ firstName: people.firstName, lastName: people.lastName, preferredName: people.preferredName, phone: people.phone, email: people.email, address: people.address, city: people.city, membershipNumber: people.membershipNumber })
      .from(people)
      .where(and(eq(people.id, m.personId), eq(people.organizationId, m.orgId)))
      .limit(1);
    if (!p) throw new NotFoundError();
    const [hm] = await tx
      .select({ id: households.id, name: households.name, address: households.address })
      .from(householdMembers)
      .innerJoin(households, eq(households.id, householdMembers.householdId))
      .where(eq(householdMembers.personId, m.personId))
      .limit(1);
    const household = hm
      ? {
          ...hm,
          members: await tx
            .select({ id: people.id, firstName: people.firstName, lastName: people.lastName, preferredName: people.preferredName, role: householdMembers.role })
            .from(householdMembers)
            .innerJoin(people, eq(people.id, householdMembers.personId))
            .where(and(eq(householdMembers.householdId, hm.id), isNull(people.deletedAt)))
            .orderBy(asc(people.firstName)),
        }
      : null;
    const [pending] = await tx
      .select({ id: memberChangeRequests.id, changes: memberChangeRequests.changes, createdAt: memberChangeRequests.createdAt })
      .from(memberChangeRequests)
      .where(and(eq(memberChangeRequests.personId, m.personId), eq(memberChangeRequests.status, "pending")))
      .limit(1);
    return { person: p, memberNumber: p.membershipNumber, household, pending: pending ?? null };
  });
}

const changeInput = z.object({
  preferredName: z.string().trim().max(80),
  phone: z
    .string()
    .trim()
    .transform((v) => v.replace(/[\s().-]/g, ""))
    .refine((v) => v === "" || /^\+?[0-9]{7,15}$/.test(v), "Enter a valid phone number, e.g. +234 803 123 4567"),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .max(200)
    .refine((v) => v === "" || z.email().safeParse(v).success, "Enter a valid email address"),
  address: z.string().trim().max(300),
  city: z.string().trim().max(100),
  householdAddress: z.string().trim().max(300),
  note: z.string().trim().max(500),
});

/** Asks the church to update their details. Replaces any request still waiting. Returns how many fields changed. */
export async function requestProfileChange(m: Member, raw: z.input<typeof changeInput>) {
  const input = changeInput.parse(raw);
  const current = await memberProfile(m);
  const now: Record<Field, string | null> = {
    preferredName: current.person.preferredName,
    phone: current.person.phone,
    email: current.person.email,
    address: current.person.address,
    city: current.person.city,
    householdAddress: current.household?.address ?? null,
  };
  const changes: MemberChange[] = [];
  for (const field of Object.keys(EDITABLE) as Field[]) {
    if (field === "householdAddress" && !current.household) continue;
    const to = input[field] || null;
    if ((now[field] ?? null) !== to) changes.push({ field, from: now[field] ?? null, to });
  }
  if (!changes.length) throw new ValidationError("Nothing has changed.");
  await run(m, async (tx) => {
    await tx
      .update(memberChangeRequests)
      .set({ status: "rejected", reviewedAt: new Date() })
      .where(and(eq(memberChangeRequests.personId, m.personId), eq(memberChangeRequests.status, "pending")));
    await tx.insert(memberChangeRequests).values({ organizationId: m.orgId, personId: m.personId, changes, note: input.note || null });
    // Tell the people who can approve it. Names the fields, not the new values.
    for (const userId of await teamWithPermission(tx, m.orgId, "people.edit")) {
      await notify(tx, m.orgId, {
        userId,
        type: "member.change",
        title: `${displayName(current.person)} asked to update their details`,
        body: `From the member app: ${changes.map((c) => CHANGE_LABELS[c.field] ?? c.field).join(", ")}. Approve or turn it down.`,
        href: "/people/changes",
      });
    }
  });
  return changes.length;
}

/* ─────────────────────────── Prayer ─────────────────────────── */

export async function memberPrayers(m: Member) {
  return run(m, (tx) =>
    tx
      .select({ id: prayerRequests.id, body: prayerRequests.body, status: prayerRequests.status, visibility: prayerRequests.visibility, prayedCount: prayerRequests.prayedCount, answeredAt: prayerRequests.answeredAt, createdAt: prayerRequests.createdAt })
      .from(prayerRequests)
      .where(and(eq(prayerRequests.personId, m.personId), eq(prayerRequests.organizationId, m.orgId), isNull(prayerRequests.deletedAt)))
      .orderBy(desc(prayerRequests.createdAt))
      .limit(50),
  );
}

export async function submitPrayer(m: Member, raw: { body: string; privacy: string; urgent: boolean }) {
  const visibility = raw.privacy === "team" ? "team" : "private";
  await run(m, (tx) =>
    createPrayer(systemCtx(m.orgId), { body: raw.body, visibility, urgency: raw.urgent ? "urgent" : "normal", personId: m.personId, source: "website" }, tx),
  );
}

/* ─────────────────────────── Giving ─────────────────────────── */

export async function memberGiving(m: Member, year?: number) {
  return run(m, async (tx) => {
    const { today } = await churchCalendar(tx, m.orgId);
    const y = year && year >= 2000 && year <= 2100 ? year : Number(today.slice(0, 4));
    const rows = await tx
      .select({ id: donations.id, receivedAt: donations.receivedAt, amountMinor: donations.amountMinor, currency: donations.currency, method: donations.method, fundName: funds.name })
      .from(donations)
      .innerJoin(funds, eq(funds.id, donations.fundId))
      .where(and(eq(donations.personId, m.personId), eq(donations.organizationId, m.orgId), gte(donations.receivedAt, `${y}-01-01`), lt(donations.receivedAt, `${y + 1}-01-01`)))
      .orderBy(desc(donations.receivedAt));
    const totals = new Map<string, number>();
    for (const r of rows) totals.set(r.currency, (totals.get(r.currency) ?? 0) + r.amountMinor);
    const [first] = await tx
      .select({ y: sql<string>`min(extract(year from ${donations.receivedAt}))::text` })
      .from(donations)
      .where(eq(donations.personId, m.personId));
    const from = Number(first?.y ?? y) || y;
    return { year: y, thisYear: Number(today.slice(0, 4)), firstYear: Math.min(from, y), rows, totals: [...totals].map(([currency, total]) => ({ currency, total })) };
  });
}

/** What the home screen shows. */
export async function memberHome(m: Member) {
  const [news, upcoming, mine] = await Promise.all([memberAnnouncements(m, 3), memberEvents(m), memberGroups(m)]);
  const [pendingPrayer] = await run(m, (tx) =>
    tx
      .select({ n: sql<number>`count(*)::int` })
      .from(prayerRequests)
      .where(and(eq(prayerRequests.personId, m.personId), isNull(prayerRequests.deletedAt), notInArray(prayerRequests.status, ["answered", "closed"]))),
  );
  return { news, upcoming: upcoming.slice(0, 3), groups: mine, openPrayers: pendingPrayer?.n ?? 0 };
}

export type MemberEvent = Awaited<ReturnType<typeof memberEvents>>[number];
export const memberEventById = async (m: Member, id: string) => (await memberEvents(m)).find((e) => e.id === id) ?? null;
