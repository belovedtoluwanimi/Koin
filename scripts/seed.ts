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
import { db, runAsSystem } from "../src/server/db";
import * as s from "../src/server/db/schema";
import { buildGraceCity, FIRST, LAST, makeUser, pick } from "../src/server/demo/grace-city";
import { createOrganization } from "../src/server/services/organizations";

const PASSWORD = "koin-demo-2026";
const seedGrace = (hash: string) => buildGraceCity({ slug: "grace-city", domain: "gracecity.demo", hash });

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
