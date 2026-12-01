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
    await tx.update(s.subscriptions).set({ planCode: "growth", status: "active" }).where(eq(s.subscriptions.organizationId, orgId));
    await addMember(tx, orgId, team.david, R.pastor, "Senior Pastor");
    await addMember(tx, orgId, team.john, R.followup_leader, "Follow-Up Coordinator");
    await addMember(tx, orgId, team.tolu, R.followup_leader, "Welcome Team");
    await addMember(tx, orgId, team.esther, R.care_team, "Care Team Lead");
    await addMember(tx, orgId, team.ruth, R.prayer_team, "Prayer Coordinator");
    await addMember(tx, orgId, team.samuel, R.discipleship_leader, "Discipleship Pastor");
    await addMember(tx, orgId, team.grace, R.group_leader, "Young Adults Leader");
    await addMember(tx, orgId, team.kunle, R.group_leader, "Home Cell Leader");
  });

  const staff = Object.values(team);
  const followers = [team.john, team.tolu];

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
        firstVisitAt: dateStr(firstVisit),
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

    // ── Attendance (Sunday services, last 12 weeks) ─────────
    const sundays: string[] = [];
    const d = new Date();
    d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 7) % 7));
    for (let w = 0; w < 12; w++) sundays.push(dateStr(new Date(d.getTime() - w * 7 * 86400_000)));
    const att: (typeof s.attendance.$inferInsert)[] = [];
    regulars.forEach((p, idx) => {
      const faithful = rand();
      const drifted = idx % 40 === 7; // a few people whose engagement has changed
      sundays.forEach((day, w) => {
        if (drifted && w < 5) return;
        if (rand() < 0.35 + faithful * 0.55) att.push({ organizationId: orgId, personId: p.id, kind: "service", date: day });
      });
    });
    for (let i = 0; i < att.length; i += 2000) await tx.insert(s.attendance).values(att.slice(i, i + 2000));

    // ── Follow-up journeys for visitors ─────────────────────
    const stages = await tx.select().from(s.followUpStages).where(eq(s.followUpStages.organizationId, orgId)).orderBy(s.followUpStages.position);
    for (const [i, v] of visitors.entries()) {
      const age = int(0, 40);
      const stageIdx = age < 3 ? int(0, 1) : Math.min(int(1, 6), Math.floor(age / 6) + int(0, 2));
      const assigned = chance(0.9) ? followers[i % 2]! : null;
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
    for (const [i, name] of GROUP_NAMES.entries()) {
      const leader = name.startsWith("Young Adults") ? team.grace : name.endsWith("Cell") ? team.kunle : pick(staff);
      const [g] = await tx
        .insert(s.groups)
        .values({
          organizationId: orgId,
          name,
          category: name.includes("Cell") ? "Home Cell" : name.includes("Team") || name.includes("Choir") ? "Serving" : "Community",
          leaderId: leader,
          meetingDay: pick(["Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]),
          meetingTime: pick(["6:00 PM", "6:30 PM", "7:00 PM", "10:00 AM"]),
          location: pick(CITIES),
          description: `A place to belong, grow and serve together.`,
          isActive: i < 40,
        })
        .returning({ id: s.groups.id });
      groupIds.push(g!.id);
      const members = Array.from({ length: int(8, 22) }, () => pick(regulars));
      const uniq = [...new Map(members.map((m) => [m.id, m])).values()];
      await tx.insert(s.groupMembers).values(uniq.map((m) => ({ organizationId: orgId, groupId: g!.id, personId: m.id, joinedAt: daysAgo(int(40, 400)) }))).onConflictDoNothing();
      const meetings = [7, 14, 21, 28].map((n) => dateStr(daysAgo(n - 2)));
      const rows: (typeof s.attendance.$inferInsert)[] = [];
      for (const day of meetings) for (const m of uniq) if (chance(0.72)) rows.push({ organizationId: orgId, personId: m.id, kind: "group", groupId: g!.id, date: day });
      if (rows.length) await tx.insert(s.attendance).values(rows);
    }
    await tx.insert(s.groupMembers).values({ organizationId: orgId, groupId: groupIds[0]!, personId: sarah.id }).onConflictDoNothing();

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
    ["admin@hopechapel.demo", "Owner (second church)"],
  ])
    console.log(`  ${email.padEnd(26)} ${role}`);
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
