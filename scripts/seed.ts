/**
 * Demo data for local development and product demos.
 * Everything here is fictional. Usage: npm run db:seed
 *
 * Creates:
 *  - Grace City Church (≈1,842 people, 73 recent visitors, 34 prayer requests,
 *    12 care cases, 8 discipleship pathways, 42 groups) with a full team
 *  - Hope Chapel, a second church, to demonstrate tenant isolation
 * All demo users share the password printed at the end.
 */
import { config } from "dotenv";
config({ path: process.env.DOTENV_CONFIG_PATH ?? ".env" });

import { eq, sql } from "drizzle-orm";
import { addDays, lastWeekday, todayIn, zonedToUtc } from "../src/lib/dates";
import { hashPassword } from "../src/server/auth/crypto";
import { db, runAsSystem, type Tx } from "../src/server/db";
import * as s from "../src/server/db/schema";
import { createOrganization } from "../src/server/services/organizations";

const PASSWORD = "koin-demo-2026";
let seed = 20261201;
const rand = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
const pick = <T,>(a: readonly T[]) => a[Math.floor(rand() * a.length)]!;
const chance = (p: number) => rand() < p;
const int = (min: number, max: number) => Math.floor(rand() * (max - min + 1)) + min;
const daysAgo = (d: number, h = 10) => new Date(Date.now() - d * 86400_000 - h * 3600_000 - int(0, 7200) * 1000);
const dateStr = (d: Date) => d.toISOString().slice(0, 10);

const FIRST = [
  "Adaeze", "Chidi", "Funmilayo", "Tunde", "Ngozi", "Emeka", "Bisola", "Kelechi", "Amara", "Segun", "Yetunde", "Ifeanyi", "Temitope", "Obinna",
  "Kemi", "Babajide", "Chiamaka", "Olumide", "Zainab", "Kwame", "Abena", "Kofi", "Ama", "Yaw", "Esi", "Thabo", "Lerato", "Sipho", "Naledi",
  "Wanjiru", "Kamau", "Achieng", "Otieno", "Grace", "Daniel", "Sarah", "Michael", "Ruth", "Samuel", "Esther", "David", "Deborah", "Joseph",
  "Mary", "Peter", "Hannah", "Paul", "Rebecca", "James", "Lydia", "Matthew", "Naomi", "Andrew", "Priscilla", "Timothy", "Joy", "Victor",
  "Blessing", "Favour", "Precious", "Emmanuel", "Faith", "Gift", "Mercy", "Praise", "Sophie", "Liam", "Olivia", "Noah", "Emma", "Ethan",
];
const LAST = [
  "Adeyemi", "Okafor", "Balogun", "Eze", "Okonkwo", "Adebayo", "Nwosu", "Ogunleye", "Chukwu", "Bello", "Afolabi", "Ibekwe", "Oyelaran",
  "Mensah", "Owusu", "Boateng", "Asante", "Nkosi", "Dlamini", "Mwangi", "Otieno", "Kariuki", "Johnson", "Williams", "Thompson", "Okoro",
  "Ojo", "Fashola", "Akande", "Uche", "Obi", "Danjuma", "Lawal", "Ekpo", "Etim", "Amadi", "Nnamdi", "Agbaje", "Ilesanmi", "Coker",
];
const CITIES = ["Lekki", "Ikeja", "Yaba", "Surulere", "Ajah", "Victoria Island", "Gbagada", "Magodo", "Ikoyi", "Festac"];
const HOW_HEARD = ["A friend invited me", "Instagram", "Walked past the building", "Family member", "Google search", "Online service", "Outreach event"];
const PRAYERS = [
  ["health", "Please pray for my mother's recovery after surgery this week."],
  ["provision", "I'm believing God for a new job. My contract ends this month."],
  ["family", "Pray for peace and restoration in my marriage."],
  ["guidance", "I have a big decision about relocating abroad. Pray for wisdom."],
  ["health", "My son has been unwell for two weeks. Doctors are still running tests."],
  ["salvation", "Please pray for my father to come to know Jesus."],
  ["thanksgiving", "Thank God with me — I passed my professional exams!"],
  ["family", "Pray for my sister who is expecting her first baby next month."],
  ["provision", "Our small business is struggling. Pray for favour and customers."],
  ["guidance", "Starting university in January. Pray I find good community there."],
  ["health", "Struggling with anxiety and sleepless nights. Please pray for peace."],
  ["general", "Pray for our community outreach this Saturday."],
] as const;
const CARE = [
  ["Bereavement support after loss of father", "grief", "high"],
  ["Hospital visit — recovering from surgery", "health", "normal"],
  ["Marriage counselling request", "relationship", "high"],
  ["Lost job, needs practical support", "financial", "normal"],
  ["New mother — meal train", "family", "low"],
  ["Struggling with faith after miscarriage", "spiritual", "urgent"],
  ["Elderly member living alone", "family", "normal"],
  ["Student far from home, feeling isolated", "spiritual", "low"],
  ["Medical bills support", "financial", "high"],
  ["Recently divorced, needs community", "relationship", "normal"],
  ["Recovering from a car accident", "health", "normal"],
  ["Family conflict — needs mediation", "family", "urgent"],
] as const;
const GROUP_NAMES = [
  "Young Adults Lekki", "Young Adults Yaba", "Marriage Builders", "Women of Purpose", "Men of Valour", "Campus Fellowship", "Ikeja Home Cell",
  "Ajah Home Cell", "Gbagada Home Cell", "Surulere Home Cell", "Magodo Home Cell", "VI Professionals", "Creatives Collective", "Choir",
  "Ushering Team", "Media Team", "Children's Church Volunteers", "Teens Bible Study", "Seniors Fellowship", "Singles Connect",
  "New Parents Circle", "Prayer Warriors", "Outreach Team", "Hospitality Team", "Festac Home Cell", "Ikoyi Home Cell", "Lekki Phase 1 Cell",
  "Bible Study Tuesday", "Bible Study Thursday", "Sports Fellowship", "Business Leaders", "Medical Professionals", "Tech Fellowship",
  "Book Club", "Recovery Group", "Grief Share", "Financial Peace", "Couples Dinner", "Worship Team", "Drama Ministry", "Sanctuary Team", "Car Park Team",
];
const PATHWAYS: { name: string; description: string; steps: string[] }[] = [
  { name: "Next Steps", description: "For anyone exploring what it means to belong at Grace City.", steps: ["Our story", "Our beliefs", "Our family", "Your next step"] },
  { name: "Baptism Class", description: "Preparing to publicly declare faith in Jesus.", steps: ["What baptism means", "Your testimony", "Baptism Sunday"] },
  { name: "Membership", description: "Becoming a covenant member of the church family.", steps: ["Vision & values", "Church structure", "Serving", "Covenant"] },
  { name: "Leadership Foundations", description: "For emerging group leaders.", steps: ["Character", "Shepherding", "Facilitating", "Care & safeguarding", "Multiplication"] },
  { name: "Marriage Preparation", description: "Eight sessions for engaged couples.", steps: ["Covenant", "Communication", "Conflict", "Finances", "Intimacy", "Family", "Faith", "Vision"] },
  { name: "Serve Team Training", description: "Getting ready to serve on Sundays.", steps: ["Heart of serving", "Team rhythms", "Safeguarding"] },
  { name: "Prayer School", description: "Growing in a life of prayer.", steps: ["Why we pray", "Ways to pray", "Praying scripture", "Intercession"] },
];

async function makeUser(name: string, email: string, hash: string) {
  const [u] = await db()
    .insert(s.users)
    .values({ name, email, passwordHash: hash, emailVerifiedAt: new Date() })
    .onConflictDoUpdate({ target: s.users.email, set: { name } })
    .returning({ id: s.users.id });
  return u!.id;
}

async function addMember(tx: Tx, orgId: string, userId: string, roleId: string, title: string) {
  await tx.insert(s.organizationMemberships).values({ organizationId: orgId, userId, roleId, title, lastActiveAt: daysAgo(int(0, 3)) }).onConflictDoNothing();
}

type SeedPerson = { id: string; status: string; firstName: string; lastName: string };
const TZ = "Africa/Lagos";
const today = () => todayIn(TZ);

async function seedSundays(
  tx: Tx,
  orgId: string,
  usherId: string,
  regulars: SeedPerson[],
  inserted: SeedPerson[],
  rows: (typeof s.people.$inferInsert)[],
) {
  await tx.update(s.services).set({ name: "First Service", weekday: 0, time: "08:00" }).where(eq(s.services.organizationId, orgId));
  const [first] = await tx.select({ id: s.services.id }).from(s.services).where(eq(s.services.organizationId, orgId));
  const [second] = await tx.insert(s.services).values({ organizationId: orgId, name: "Second Service", weekday: 0, time: "10:30" }).returning({ id: s.services.id });
  await tx.insert(s.services).values({ organizationId: orgId, name: "Midweek Communion", weekday: 3, time: "18:00", isActive: false });

  const lastSunday = lastWeekday(today());
  const sundays = Array.from({ length: 13 }, (_, w) => addDays(lastSunday, -7 * w)); // newest first
  const occ = new Map<string, string>(); // `${service}:${date}` → occurrence id
  for (const day of sundays) {
    for (const svc of [first!.id, second!.id]) {
      const [o] = await tx
        .insert(s.serviceOccurrences)
        .values({ organizationId: orgId, serviceId: svc, date: day, recordedById: usherId, createdAt: new Date(`${day}T12:00:00Z`) })
        .returning({ id: s.serviceOccurrences.id });
      occ.set(`${svc}:${day}`, o!.id);
    }
  }

  const att: (typeof s.attendance.$inferInsert)[] = [];
  const firstTimers = new Map<string, number>();
  const mark = (personId: string, svc: string, day: string) =>
    att.push({ organizationId: orgId, personId, kind: "service", date: day, occurrenceId: occ.get(`${svc}:${day}`)!, recordedById: usherId, createdAt: new Date(`${day}T09:00:00Z`) });

  regulars.forEach((p, idx) => {
    const faithful = rand();
    const svc = chance(0.55) ? first!.id : second!.id;
    const drifted = idx % 40 === 7; // a few people whose engagement has changed
    sundays.forEach((day, w) => {
      if (drifted && w < 5) return;
      if (rand() < 0.35 + faithful * 0.55) mark(p.id, svc, day);
    });
  });
  // Visitors: present on their first Sunday; many come back within a few weeks.
  inserted.forEach((p, i) => {
    if (p.status !== "visitor") return;
    const firstSunday = rows[i]!.firstVisitAt as string;
    if (!sundays.includes(firstSunday)) return;
    const svc = chance(0.5) ? first!.id : second!.id;
    mark(p.id, svc, firstSunday);
    firstTimers.set(`${svc}:${firstSunday}`, (firstTimers.get(`${svc}:${firstSunday}`) ?? 0) + 1);
    for (const later of [7, 14, 21]) {
      const day = addDays(firstSunday, later);
      if (sundays.includes(day) && chance(later === 7 ? 0.5 : 0.35)) mark(p.id, svc, day);
    }
  });
  for (let i = 0; i < att.length; i += 2000) await tx.insert(s.attendance).values(att.slice(i, i + 2000)).onConflictDoNothing();

  // Ushers' headcount: roll-call misses people, and children are counted separately.
  const counts = new Map<string, number>();
  for (const a of att) counts.set(a.occurrenceId!, (counts.get(a.occurrenceId!) ?? 0) + 1);
  for (const [key, id] of occ) {
    const marked = counts.get(id) ?? 0;
    const adults = Math.round(marked * (1.15 + rand() * 0.2));
    const men = Math.round(adults * (0.4 + rand() * 0.06));
    await tx
      .update(s.serviceOccurrences)
      .set({ men, women: adults - men, children: int(70, 150), firstTimers: (firstTimers.get(key) ?? 0) + int(2, 9) })
      .where(eq(s.serviceOccurrences.id, id));
  }
}

async function seedFamilies(tx: Tx, orgId: string, regulars: SeedPerson[], sarahId: string) {
  const t = today();
  const STREETS = ["Admiralty Way", "Ajose Adeogun St", "Bode Thomas St", "Allen Avenue", "Adeola Odeku St", "Herbert Macaulay Way", "Ogunlana Drive"];
  const pool = regulars.filter((p) => p.id !== sarahId);
  for (let h = 0; h < 24; h++) {
    const head = pool[20 + h * 5]!;
    const spouse = pool[21 + h * 5]!;
    const kids = Array.from({ length: int(0, 3) }, (_, k) => pool[900 + h * 3 + k]!);
    const surname = head.lastName;
    // Two couples celebrate their wedding anniversary this week.
    const anniversary = h < 2 ? `${int(1998, 2018)}-${addDays(t, h === 0 ? 2 : 5).slice(5)}` : dateStr(new Date(Date.UTC(int(1990, 2021), int(0, 11), int(1, 28))));
    await tx.update(s.people).set({ maritalStatus: "married", weddingAnniversary: anniversary, gender: "male" }).where(eq(s.people.id, head.id));
    await tx.update(s.people).set({ lastName: surname, maritalStatus: "married", weddingAnniversary: anniversary, gender: "female" }).where(eq(s.people.id, spouse.id));
    for (const k of kids) {
      await tx
        .update(s.people)
        .set({ lastName: surname, maritalStatus: "single", dateOfBirth: dateStr(new Date(Date.UTC(int(2008, 2020), int(0, 11), int(1, 28)))) })
        .where(eq(s.people.id, k.id));
    }
    const [row] = await tx
      .insert(s.households)
      .values({ organizationId: orgId, name: `The ${surname} Family`, address: `${int(2, 48)} ${pick(STREETS)}, ${pick(CITIES)}`, primaryContactId: head.id })
      .returning({ id: s.households.id });
    await tx
      .insert(s.householdMembers)
      .values([
        { organizationId: orgId, householdId: row!.id, personId: head.id, role: "head" as const },
        { organizationId: orgId, householdId: row!.id, personId: spouse.id, role: "spouse" as const },
        ...kids.map((k) => ({ organizationId: orgId, householdId: row!.id, personId: k.id, role: "child" as const })),
      ])
      .onConflictDoNothing();
  }
  // Birthdays this week (one today), for the "Celebrations" widget.
  for (let i = 0; i < 7; i++) {
    const p = pool[400 + i]!;
    await tx
      .update(s.people)
      .set({ dateOfBirth: `${int(1968, 2004)}-${addDays(t, i === 0 ? 0 : int(1, 6)).slice(5)}`, phone: `+23480${int(10000000, 99999999)}` })
      .where(eq(s.people.id, p.id));
  }
}

async function seedEvents(tx: Tx, orgId: string, creatorId: string, regulars: SeedPerson[], visitors: SeedPerson[]) {
  const t = today();
  const at = (days: number, time: string) => zonedToUtc(`${addDays(t, days)}T${time}`, TZ)!;
  const defs = [
    {
      title: "Couples' Dinner Night",
      description: "An evening of great food, good music and honest conversation for married and engaged couples. Dress: smart casual.",
      startsAt: at(9, "18:00"),
      endsAt: at(9, "21:30"),
      location: "Grace City Fellowship Hall, Lekki",
      capacity: 60,
      isPublic: true,
      registrations: 22,
      guests: 1,
    },
    {
      title: "Youth Game Night",
      description: "Board games, FIFA tournament, suya and new friends. Ages 13–19 — bring a friend!",
      startsAt: at(15, "17:00"),
      endsAt: at(15, "20:00"),
      location: "Youth Centre, 12 Admiralty Way",
      capacity: 80,
      isPublic: true,
      registrations: 31,
      guests: 0,
    },
    {
      title: "Leadership Retreat",
      description: "A day of vision, prayer and planning for group leaders and ministry heads.",
      startsAt: at(24, "09:00"),
      endsAt: at(24, "16:00"),
      location: "Epe Resort, Lagos",
      capacity: 40,
      isPublic: false,
      registrations: 18,
      guests: 0,
    },
    {
      title: "Thanksgiving Picnic",
      description: "Church family picnic after the thanksgiving service.",
      startsAt: at(-20, "13:00"),
      endsAt: at(-20, "17:00"),
      location: "Muri Okunola Park, Victoria Island",
      capacity: 150,
      isPublic: true,
      registrations: 46,
      guests: 1,
    },
  ];
  for (const [i, e] of defs.entries()) {
    const [row] = await tx
      .insert(s.events)
      .values({
        organizationId: orgId,
        title: e.title,
        description: e.description,
        startsAt: e.startsAt,
        endsAt: e.endsAt,
        location: e.location,
        capacity: e.capacity,
        isPublic: e.isPublic,
        registrationOpen: true,
        createdById: creatorId,
        createdAt: daysAgo(30),
      })
      .returning({ id: s.events.id });
    const past = e.startsAt < new Date();
    const chosen = new Map<string, SeedPerson>();
    while (chosen.size < e.registrations) {
      const p = i === 1 && chance(0.3) ? pick(visitors) : pick(regulars);
      chosen.set(p.id, p);
    }
    for (const p of chosen.values()) {
      const status = past ? (chance(0.8) ? "attended" : "registered") : chance(0.06) ? "cancelled" : "registered";
      await tx.insert(s.eventRegistrations).values({
        organizationId: orgId,
        eventId: row!.id,
        personId: p.id,
        status,
        guests: e.guests && chance(0.7) ? e.guests : 0,
        source: chance(0.6) ? "public_form" : "manual",
        createdAt: daysAgo(int(1, 20)),
      });
      if (status === "attended") {
        await tx.insert(s.attendance).values({ organizationId: orgId, personId: p.id, kind: "event", eventId: row!.id, date: todayIn(TZ, e.startsAt) });
      }
    }
  }
}

async function seedGiving(tx: Tx, orgId: string, recorderId: string, regulars: SeedPerson[], sarahId: string) {
  const fundRows = await tx.select().from(s.funds).where(eq(s.funds.organizationId, orgId));
  const fund = (name: string) => fundRows.find((f) => f.name === name)!.id;
  const lastSunday = lastWeekday(today());
  const rows: (typeof s.donations.$inferInsert)[] = [];
  const naira = (min: number, max: number, step = 500) => Math.round(int(min, max) / step) * step * 100;
  // Sunday offering batches (anonymous totals per fund) for 13 weeks.
  for (let w = 0; w < 13; w++) {
    const day = addDays(lastSunday, -7 * w);
    rows.push({ organizationId: orgId, fundId: fund("Offering"), amountMinor: naira(380_000, 920_000, 50), method: "cash", receivedAt: day, note: "Sunday offering (both services)", recordedById: recorderId });
    if (chance(0.5)) rows.push({ organizationId: orgId, fundId: fund("Building"), amountMinor: naira(80_000, 400_000), method: "cash", receivedAt: day, note: "Building fund basket", recordedById: recorderId });
    if (w % 4 === 1) rows.push({ organizationId: orgId, fundId: fund("Welfare"), amountMinor: naira(40_000, 150_000), method: "cash", receivedAt: day, note: "Welfare collection", recordedById: recorderId });
  }
  // Tithes and personal gifts from ~180 givers over the last three months.
  const givers = [sarahId, ...regulars.slice(30, 210).map((p) => p.id)];
  for (const personId of givers) {
    const base = personId === sarahId ? 45_000 : int(5, 250) * 1000;
    const method = pick(["transfer", "transfer", "transfer", "cash", "card"] as const);
    for (let m = 0; m < 3; m++) {
      if (personId !== sarahId && chance(0.18)) continue;
      const received = addDays(lastSunday, -28 * m - int(0, 20));
      rows.push({
        organizationId: orgId,
        personId,
        fundId: fund("Tithe"),
        amountMinor: base * 100,
        method,
        reference: method === "transfer" ? `TRF/${int(100000, 999999)}` : null,
        receivedAt: received > today() ? today() : received,
        recordedById: recorderId,
      });
      if (chance(0.12)) {
        rows.push({ organizationId: orgId, personId, fundId: fund(pick(["Building", "Missions", "Welfare"])), amountMinor: naira(5_000, 100_000), method, receivedAt: addDays(received, -int(0, 6)), recordedById: recorderId });
      }
    }
  }
  for (let i = 0; i < rows.length; i += 500) await tx.insert(s.donations).values(rows.slice(i, i + 500));
}

async function seedGrace(hash: string) {
  const ownerId = await makeUser("Funmi Adebayo", "admin@gracecity.demo", hash);
  const org = await createOrganization(ownerId, { name: "Grace City Church", withPathway: true });
  const orgId = org.id;
  const R = org.roleIds;

  const team = {
    david: await makeUser("Pastor David Okonkwo", "david@gracecity.demo", hash),
    john: await makeUser("John Mensah", "john@gracecity.demo", hash),
    tolu: await makeUser("Tolu Bakare", "tolu@gracecity.demo", hash),
    esther: await makeUser("Esther Nwosu", "esther@gracecity.demo", hash),
    ruth: await makeUser("Ruth Afolabi", "ruth@gracecity.demo", hash),
    samuel: await makeUser("Samuel Eze", "samuel@gracecity.demo", hash),
    grace: await makeUser("Grace Owusu", "grace@gracecity.demo", hash),
    kunle: await makeUser("Kunle Coker", "kunle@gracecity.demo", hash),
    bisi: await makeUser("Bisi Lawal", "bisi@gracecity.demo", hash),
    femi: await makeUser("Femi Adeyemi", "femi@gracecity.demo", hash),
    ada: await makeUser("Ada Nwosu", "ada@gracecity.demo", hash),
    nkechi: await makeUser("Nkechi Obi", "nkechi@gracecity.demo", hash),
  };

  await runAsSystem(async (tx) => {
    await tx
      .update(s.organizations)
      .set({
        slug: "grace-city",
        description: "A church in the heart of Lagos, gathering every Sunday at 8am and 10:30am.",
        address: "12 Admiralty Way",
        city: "Lekki, Lagos",
        country: "Nigeria",
        timezone: "Africa/Lagos",
        phone: "+234 1 555 0100",
        email: "hello@gracecity.demo",
        website: "https://gracecity.demo",
        size: "1,000–5,000",
        churchType: "Non-denominational",
        onboardingStep: 10,
        onboardingCompletedAt: daysAgo(120),
        createdAt: daysAgo(120),
      })
      .where(eq(s.organizations.id, orgId));
    await tx
      .update(s.organizationSettings)
      .set({ ministries: ["Worship", "Children", "Youth", "Young Adults", "Hospitality", "Media", "Outreach", "Prayer"] })
      .where(eq(s.organizationSettings.organizationId, orgId));
    await tx.update(s.subscriptions).set({ planCode: "enterprise", status: "active" }).where(eq(s.subscriptions.organizationId, orgId));
    await addMember(tx, orgId, team.david, R.pastor, "Senior Pastor");
    await addMember(tx, orgId, team.john, R.followup_leader, "Follow-Up Coordinator");
    await addMember(tx, orgId, team.tolu, R.followup_leader, "Welcome Team");
    await addMember(tx, orgId, team.esther, R.care_team, "Care Team Lead");
    await addMember(tx, orgId, team.ruth, R.prayer_team, "Prayer Coordinator");
    await addMember(tx, orgId, team.samuel, R.discipleship_leader, "Discipleship Pastor");
    await addMember(tx, orgId, team.grace, R.group_leader, "Young Adults Leader");
    await addMember(tx, orgId, team.kunle, R.group_leader, "Home Cell Leader");
    await addMember(tx, orgId, team.bisi, R.finance, "Finance Officer");
    await addMember(tx, orgId, team.femi, R.sunday_school_superintendent, "Sunday School Superintendent");
    await addMember(tx, orgId, team.ada, R.followup_team, "Follow-Up Team");
    await addMember(tx, orgId, team.nkechi, R.house_fellowship_coordinator, "House Fellowship Coordinator");
  });

  const staff = Object.values(team);
  const followers = [team.john, team.tolu, team.ada];

  return runAsSystem(async (tx) => {
    // ── People ──────────────────────────────────────────────
    const used = new Set<string>();
    const peopleRows: (typeof s.people.$inferInsert)[] = [];
    const total = 1842;
    const visitorCount = 73;
    for (let i = 0; i < total; i++) {
      let first: string, last: string, key: string;
      do {
        first = pick(FIRST);
        last = pick(LAST);
        key = `${first}.${last}.${int(1, 999)}`;
      } while (used.has(key));
      used.add(key);
      const isVisitor = i < visitorCount;
      const status = isVisitor ? "visitor" : i < 260 ? "regular" : i < 1720 ? "member" : "inactive";
      const firstVisit = isVisitor ? daysAgo(int(0, 40)) : daysAgo(int(100, 2000));
      const joined = status === "member" ? daysAgo(int(60, 1800)) : null;
      peopleRows.push({
        organizationId: orgId,
        firstName: first,
        lastName: last,
        email: chance(0.8) ? `${first}.${last}${int(1, 99)}@example.com`.toLowerCase() : null,
        phone: chance(0.92) ? `+23480${int(10000000, 99999999)}` : null,
        dateOfBirth: chance(0.7) ? dateStr(new Date(Date.UTC(int(1955, 2008), int(0, 11), int(1, 28)))) : null,
        city: pick(CITIES),
        status,
        firstVisitAt: isVisitor ? lastWeekday(dateStr(firstVisit)) : dateStr(firstVisit),
        joinedAt: joined && joined > firstVisit ? dateStr(joined) : null,
        faithDecisionAt: (isVisitor && chance(0.18)) || (!isVisitor && i < 300 && chance(0.05)) ? dateStr(daysAgo(int(3, 60))) : null,
        assignedLeaderId: chance(0.15) ? pick(staff) : null,
        ministries: chance(0.3) ? [pick(["Worship", "Children", "Hospitality", "Media", "Outreach", "Prayer"])] : [],
        tags: [
          ...(chance(0.12) ? ["volunteer"] : []),
          ...(chance(0.08) ? ["student"] : []),
          ...(chance(0.05) ? ["choir"] : []),
          ...(isVisitor && chance(0.3) ? ["wants-group"] : []),
        ],
        whatsappOptIn: chance(0.7),
        createdAt: firstVisit,
      });
    }
    const inserted: { id: string; status: string; firstName: string; lastName: string; faith: string | null }[] = [];
    for (let i = 0; i < peopleRows.length; i += 500) {
      inserted.push(
        ...(await tx
          .insert(s.people)
          .values(peopleRows.slice(i, i + 500))
          .returning({ id: s.people.id, status: s.people.status, firstName: s.people.firstName, lastName: s.people.lastName, faith: s.people.faithDecisionAt })),
      );
    }
    const visitors = inserted.filter((p) => p.status === "visitor");
    const regulars = inserted.filter((p) => p.status === "member" || p.status === "regular");
    const sarah = regulars[0]!;
    await tx.update(s.people).set({ firstName: "Sarah", lastName: "Johnson", firstVisitAt: "2026-08-12", joinedAt: "2026-10-03", assignedLeaderId: team.david }).where(eq(s.people.id, sarah.id));
    sarah.firstName = "Sarah";
    sarah.lastName = "Johnson";

    // ── Sunday services: First & Second Service, 13 weeks of roll-call + headcounts ──
    await seedSundays(tx, orgId, team.tolu, regulars, inserted, peopleRows);

    // ── Follow-up journeys for visitors ─────────────────────
    const stages = await tx.select().from(s.followUpStages).where(eq(s.followUpStages.organizationId, orgId)).orderBy(s.followUpStages.position);
    for (const [i, v] of visitors.entries()) {
      const age = int(0, 40);
      const stageIdx = age < 3 ? int(0, 1) : Math.min(int(1, 6), Math.floor(age / 6) + int(0, 2));
      const assigned = chance(0.9) ? followers[i % followers.length]! : null;
      const contacted = stageIdx >= 2;
      const [f] = await tx
        .insert(s.followUps)
        .values({
          organizationId: orgId,
          personId: v.id,
          stageId: stages[stageIdx]!.id,
          assignedToId: assigned,
          source: pick(["public_form", "public_form", "qr", "manual", "event", "website"] as const),
          howHeard: pick(HOW_HEARD),
          wantsContact: chance(0.92),
          wantsGroup: chance(0.35),
          visitDate: dateStr(daysAgo(age)),
          lastContactAt: contacted ? daysAgo(Math.max(0, age - 2)) : null,
          createdAt: daysAgo(age),
        })
        .returning({ id: s.followUps.id });
      await tx.insert(s.activities).values({
        organizationId: orgId,
        personId: v.id,
        type: "visit",
        summary: "First visit",
        permission: "followup.view",
        resourceType: "follow_up",
        resourceId: f!.id,
        occurredAt: daysAgo(age, 0),
      });
      const due = daysAgo(age - 2);
      const done = contacted && chance(0.85);
      await tx.insert(s.followUpTasks).values({
        organizationId: orgId,
        followUpId: f!.id,
        personId: v.id,
        title: done ? "Welcome call" : stageIdx >= 2 ? "Check in again" : "Welcome call",
        method: pick(["whatsapp", "whatsapp", "call", "sms"] as const),
        assignedToId: assigned,
        dueAt: done ? due : age < 4 ? new Date(Date.now() + int(2, 48) * 3600_000) : daysAgo(int(0, 4)),
        status: done ? "completed" : "pending",
        completedAt: done ? due : null,
        completedById: done ? assigned : null,
        outcome: done ? pick(["Lovely conversation — coming back Sunday", "Left a voice note, replied with thanks", "Prayed together on the phone"]) : null,
        createdAt: daysAgo(age),
      });
      if (done) {
        await tx.insert(s.activities).values({
          organizationId: orgId,
          personId: v.id,
          actorId: assigned,
          type: "followup.completed",
          summary: "Follow-up completed — Welcome call",
          permission: "followup.view",
          occurredAt: due,
        });
      }
    }

    // ── Groups ─────────────────────────────────────────────
    const groupIds: string[] = [];
    const fellowshipPool = [...regulars].sort(() => rand() - 0.5);
    for (const [i, name] of GROUP_NAMES.entries()) {
      const leader = name.startsWith("Young Adults") ? team.grace : name.endsWith("Cell") ? team.kunle : pick(staff);
      const [g] = await tx
        .insert(s.groups)
        .values({
          organizationId: orgId,
          name,
          category: name.includes("Cell") ? "Home Cell" : name.includes("Team") || name.includes("Choir") ? "Serving" : "Community",
          kind: name.includes("Cell") ? "house_fellowship" : "small_group",
          leaderId: leader,
          meetingDay: pick(["Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]),
          meetingTime: pick(["6:00 PM", "6:30 PM", "7:00 PM", "10:00 AM"]),
          location: name.includes("Cell") ? name.replace(/ (Home )?Cell$/, "") : pick(CITIES),
          description: `A place to belong, grow and serve together.`,
          isActive: i < 40,
        })
        .returning({ id: s.groups.id });
      groupIds.push(g!.id);
      // One house fellowship per person: cells take from a shared pool so nobody is in two.
      const members = name.includes("Cell") ? fellowshipPool.splice(0, int(8, 16)) : Array.from({ length: int(8, 22) }, () => pick(regulars));
      const uniq = [...new Map(members.map((m) => [m.id, m])).values()];
      await tx.insert(s.groupMembers).values(uniq.map((m) => ({ organizationId: orgId, groupId: g!.id, personId: m.id, joinedAt: daysAgo(int(40, 400)) }))).onConflictDoNothing();
      const meetings = [7, 14, 21, 28].map((n) => dateStr(daysAgo(n - 2)));
      const rows: (typeof s.attendance.$inferInsert)[] = [];
      for (const day of meetings) for (const m of uniq) if (chance(0.72)) rows.push({ organizationId: orgId, personId: m.id, kind: "group", groupId: g!.id, date: day });
      if (rows.length) await tx.insert(s.attendance).values(rows);
    }
    await tx.insert(s.groupMembers).values({ organizationId: orgId, groupId: groupIds[0]!, personId: sarah.id }).onConflictDoNothing();

    // ── Sunday school: classes with teachers; most members placed, some left for the Placement page ──
    const classes = [
      ["Adult Bible Class", team.samuel],
      ["Young Adults Class", team.grace],
      ["Couples Class", team.david],
      ["Teens Class", team.tolu],
      ["New Believers Class", team.femi],
    ] as const;
    const classIds: string[] = [];
    for (const [cname, teacher] of classes) {
      const [c] = await tx
        .insert(s.groups)
        .values({ organizationId: orgId, name: cname, kind: "sunday_school", category: "Sunday School", leaderId: teacher, meetingDay: "Sunday", meetingTime: "9:15 AM", location: "Main campus" })
        .returning({ id: s.groups.id });
      classIds.push(c!.id);
    }
    const toPlace = regulars.filter(() => chance(0.8));
    if (toPlace.length) {
      await tx
        .insert(s.groupMembers)
        .values(toPlace.map((m, i) => ({ organizationId: orgId, groupId: classIds[i % classIds.length]!, personId: m.id, joinedAt: daysAgo(int(20, 300)) })))
        .onConflictDoNothing();
    }

    // ── Discipleship: 8 pathways (Foundations + 7) ────────────
    const pathways = await tx.select().from(s.discipleshipPathways).where(eq(s.discipleshipPathways.organizationId, orgId));
    for (const p of PATHWAYS) {
      const [row] = await tx.insert(s.discipleshipPathways).values({ organizationId: orgId, name: p.name, description: p.description }).returning();
      await tx.insert(s.discipleshipSteps).values(p.steps.map((t, i) => ({ organizationId: orgId, pathwayId: row!.id, position: i, title: t })));
      pathways.push(row!);
    }
    const mentors = [team.samuel, team.david, team.grace];
    const enrolled = new Set<string>();
    for (const [pi, pw] of pathways.entries()) {
      const steps = await tx.select().from(s.discipleshipSteps).where(eq(s.discipleshipSteps.pathwayId, pw.id)).orderBy(s.discipleshipSteps.position);
      const count = pi === 0 ? 24 : int(4, 12);
      for (let i = 0; i < count; i++) {
        const person = pi === 0 && i === 0 ? sarah : pick(regulars);
        const k = `${pw.id}:${person.id}`;
        if (enrolled.has(k)) continue;
        enrolled.add(k);
        const started = daysAgo(int(10, 90));
        const doneSteps = person.id === sarah.id ? Math.round(steps.length * 0.72) : int(0, steps.length);
        const completed = doneSteps === steps.length;
        const stalled = !completed && chance(0.3);
        const last = stalled ? daysAgo(int(25, 60)) : daysAgo(int(1, 15));
        const [part] = await tx
          .insert(s.discipleshipParticipants)
          .values({
            organizationId: orgId,
            pathwayId: pw.id,
            personId: person.id,
            mentorId: pick(mentors),
            status: completed ? "completed" : "active",
            startedAt: started,
            lastProgressAt: doneSteps ? last : null,
            completedAt: completed ? last : null,
          })
          .returning({ id: s.discipleshipParticipants.id });
        if (doneSteps) {
          await tx.insert(s.discipleshipProgress).values(steps.slice(0, doneSteps).map((st) => ({ organizationId: orgId, participantId: part!.id, stepId: st.id, completedAt: last })));
        }
      }
      await tx.insert(s.discipleshipSessions).values({
        organizationId: orgId,
        pathwayId: pw.id,
        title: `${pw.name} — Session ${int(2, 5)}`,
        startsAt: new Date(Date.now() + int(1, 12) * 86400_000),
        location: pick(["Main Auditorium", "Room 2", "Online (Zoom)", "Fellowship Hall"]),
        leaderId: pick(mentors),
      });
    }

    // ── Prayer requests (34) ─────────────────────────────────
    for (let i = 0; i < 34; i++) {
      const [cat, body] = PRAYERS[i % PRAYERS.length]!;
      const p = i === 0 ? sarah : pick(inserted);
      const status = i < 12 ? "new" : i < 20 ? "assigned" : i < 26 ? "praying" : i < 28 ? "follow_up" : "answered";
      const vis = i % 9 === 0 ? "private" : i % 7 === 0 ? "anonymous" : i % 5 === 0 ? "community" : "team";
      const created = daysAgo(i < 12 ? int(0, 6) : int(5, 45));
      const [r] = await tx
        .insert(s.prayerRequests)
        .values({
          organizationId: orgId,
          personId: p.id,
          body,
          category: cat,
          urgency: i % 11 === 3 ? "urgent" : "normal",
          visibility: vis,
          status,
          source: pick(["public_form", "manual", "qr"] as const),
          prayedCount: status === "new" ? 0 : int(1, 14),
          answeredAt: status === "answered" ? daysAgo(int(1, 10)) : null,
          testimony: status === "answered" ? pick(["God came through — thank you all for praying!", "Surgery went perfectly. Mum is home.", "I got the job!"]) : null,
          createdAt: created,
        })
        .returning({ id: s.prayerRequests.id });
      if (status !== "new") {
        await tx.insert(s.prayerAssignments).values({ organizationId: orgId, requestId: r!.id, assigneeId: team.ruth, assignedById: team.david });
      }
      await tx.insert(s.activities).values({
        organizationId: orgId,
        personId: p.id,
        type: "prayer",
        summary: "Prayer request submitted",
        permission: vis === "private" || vis === "anonymous" ? "prayer.manage" : "prayer.view",
        resourceType: "prayer_request",
        resourceId: r!.id,
        occurredAt: created,
      });
    }

    // ── Care cases (12) ──────────────────────────────────────
    for (const [i, [title, category, priority]] of CARE.entries()) {
      const p = i === 0 ? sarah : pick(regulars);
      const assigned = i < 2 ? null : i % 3 === 0 ? team.david : team.esther;
      const status = assigned ? pick(["assigned", "in_progress", "in_progress", "waiting"] as const) : "open";
      const [c] = await tx
        .insert(s.careCases)
        .values({
          organizationId: orgId,
          personId: p.id,
          title: i === 0 ? "Family support" : title,
          category: i === 0 ? "family" : category,
          priority,
          status,
          assignedToId: assigned,
          nextAction: assigned ? pick(["Call to check in", "Home visit", "Connect with benevolence fund", "Arrange meal train"]) : null,
          nextActionAt: assigned ? daysAgo(int(-5, 3)) : null,
          openedById: team.david,
          createdAt: daysAgo(int(2, 30)),
        })
        .returning({ id: s.careCases.id });
      await tx.insert(s.careNotes).values([
        { organizationId: orgId, caseId: c!.id, authorId: team.esther, body: "Spoke briefly after service. Family is grateful for the support so far.", isPrivate: false, createdAt: daysAgo(3) },
        { organizationId: orgId, caseId: c!.id, authorId: team.david, body: "Confidential: discussed details of the situation in person. Follow up gently next week.", isPrivate: true, createdAt: daysAgo(2) },
      ]);
      await tx.insert(s.activities).values({ organizationId: orgId, personId: p.id, type: "care.opened", summary: "Care case opened", permission: "care.view_all", resourceType: "care_case", resourceId: c!.id, occurredAt: daysAgo(int(2, 30)) });
    }

    // ── Sarah's story for the profile timeline ───────────────
    await tx.insert(s.activities).values([
      { organizationId: orgId, personId: sarah.id, type: "visit", summary: "First visit", permission: "followup.view", occurredAt: new Date("2026-08-13T10:00:00Z") },
      { organizationId: orgId, personId: sarah.id, type: "group.attended", summary: "Attended Young Adults Lekki", permission: "people.view", occurredAt: new Date("2026-11-28T18:00:00Z") },
      { organizationId: orgId, personId: sarah.id, actorId: team.john, type: "followup.completed", summary: "Follow-up completed — Check in again", permission: "followup.view", occurredAt: new Date("2026-12-01T09:30:00Z") },
    ]);

    // ── Messages (recorded history; WhatsApp not connected in demo) ──
    const templates = await tx.select().from(s.messageTemplates).where(eq(s.messageTemplates.organizationId, orgId));
    for (const v of visitors.slice(0, 20)) {
      const t = templates.find((x) => x.key === "welcome")!;
      await tx.insert(s.messages).values({
        organizationId: orgId,
        personId: v.id,
        channel: "whatsapp",
        toAddress: "+2348000000000",
        body: t.body.replace("{{first_name}}", v.firstName).replace("{{church_name}}", "Grace City Church"),
        templateId: t.id,
        status: "not_sent",
        statusReason: "WhatsApp isn't connected. Connect it in Administration → Integrations.",
        sentById: team.john,
        createdAt: daysAgo(int(0, 20)),
      });
    }

    // ── Notifications for the demo team ──────────────────────
    await tx.insert(s.notifications).values([
      { organizationId: orgId, userId: team.john, type: "followup.assigned", title: `New visitor: ${visitors[0]!.firstName} ${visitors[0]!.lastName}`, href: `/people/${visitors[0]!.id}` },
      { organizationId: orgId, userId: team.david, type: "care.escalated", title: "Care case escalated to you", href: "/care" },
      { organizationId: orgId, userId: ownerId, type: "system", title: "Welcome to KOIN — your workspace is ready", href: "" },
      { organizationId: orgId, userId: team.ruth, type: "prayer.assigned", title: "Urgent prayer request assigned to you", href: "/prayer" },
    ]);

    await tx.insert(s.auditLogs).values([
      { organizationId: orgId, actorId: ownerId, action: "user.role_changed", summary: "Changed Kunle Coker's role from Follow-Up Leader to Group Leader", createdAt: daysAgo(14) },
      { organizationId: orgId, actorId: ownerId, action: "integration.disconnected", summary: "Reviewed integrations (WhatsApp not yet connected)", createdAt: daysAgo(9) },
    ]);

    // ── Households, celebrations, events and giving ───────────
    await seedFamilies(tx, orgId, regulars, sarah.id);
    await seedEvents(tx, orgId, team.david, regulars, visitors);
    await seedGiving(tx, orgId, team.bisi, regulars, sarah.id);
    return { orgId, slug: "grace-city", people: inserted.length };
  });
}

async function seedHope(hash: string) {
  const ownerId = await makeUser("Kwame Asante", "admin@hopechapel.demo", hash);
  const org = await createOrganization(ownerId, { name: "Hope Chapel", withPathway: true });
  await runAsSystem(async (tx) => {
    await tx
      .update(s.organizations)
      .set({ slug: "hope-chapel", city: "Accra", country: "Ghana", timezone: "Africa/Accra", onboardingStep: 10, onboardingCompletedAt: new Date() })
      .where(eq(s.organizations.id, org.id));
    const rows = Array.from({ length: 40 }, (_, i) => ({
      organizationId: org.id,
      firstName: pick(FIRST),
      lastName: pick(LAST),
      status: (i < 6 ? "visitor" : "member") as "visitor" | "member",
    }));
    const ppl = await tx.insert(s.people).values(rows).returning({ id: s.people.id });
    await tx.insert(s.prayerRequests).values({ organizationId: org.id, personId: ppl[0]!.id, body: "Hope Chapel private request — must never appear in Grace City.", visibility: "private" });
  });
  return { slug: "hope-chapel" };
}

async function main() {
  const reset = process.argv.includes("--reset");
  const [{ n }] = (await db().execute<{ n: number }>(sql`select count(*)::int as n from organizations where slug in ('grace-city','hope-chapel')`)) as unknown as [{ n: number }];
  if (n > 0 && !reset) {
    console.log("Demo churches already exist. Run `npm run db:seed -- --reset` to recreate them.");
    process.exit(0);
  }
  if (reset) {
    await db().execute(sql`delete from organizations where slug in ('grace-city','hope-chapel')`);
    await db().execute(sql`delete from users where email like '%@gracecity.demo' or email like '%@hopechapel.demo'`);
  }
  const hash = await hashPassword(PASSWORD);
  const grace = await seedGrace(hash);
  const hope = await seedHope(hash);
  console.log(`\nSeeded ${grace.people} people in Grace City Church (/w/${grace.slug}) and Hope Chapel (/w/${hope.slug}).`);
  console.log(`\nDemo sign-ins (password: ${PASSWORD})`);
  for (const [email, role] of [
    ["admin@gracecity.demo", "Owner"],
    ["david@gracecity.demo", "Pastor"],
    ["john@gracecity.demo", "Follow-Up Leader"],
    ["esther@gracecity.demo", "Care Team"],
    ["ruth@gracecity.demo", "Prayer Team"],
    ["samuel@gracecity.demo", "Discipleship Leader"],
    ["grace@gracecity.demo", "Group Leader"],
    ["femi@gracecity.demo", "Sunday School Superintendent"],
    ["nkechi@gracecity.demo", "House Fellowship Coordinator"],
    ["ada@gracecity.demo", "Follow-Up Team"],
    ["bisi@gracecity.demo", "Finance"],
    ["admin@hopechapel.demo", "Owner (second church)"],
  ])
    console.log(`  ${email.padEnd(26)} ${role}`);
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
