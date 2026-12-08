import "server-only";
import { and, eq, like, lt, sql } from "drizzle-orm";
import { hashPassword, randomToken } from "@/server/auth/crypto";
import { db, runAsSystem } from "@/server/db";
import { organizations, users } from "@/server/db/schema";
import { buildGraceCity } from "./grace-city";

/**
 * The public demo (/demo): Grace City Church, a fictional church anyone can look around as one of three
 * people on its team. It is read-only for everyone (act() turns changes away, and Postgres refuses any
 * write to it: see runInTenant), its team are demo personas who can't sign in with a password, and it
 * gets no reminders, billing or member app. It is rebuilt every night so its dates stay current.
 */

export const DEMO_SLUG = "demo";
/** `.example` is reserved (RFC 2606): nothing can ever be delivered to these addresses. */
const DOMAIN = "gracecity.example";
const TEMP_PREFIX = "demo-next-";

export const PERSONAS = {
  pastor: {
    email: `david@${DOMAIN}`,
    name: "Pastor David Okonkwo",
    short: "Pastor David",
    role: "Senior pastor",
    sees: "The whole church at a glance: who's new, who's drifting, prayer and care, giving and reports.",
  },
  followup: {
    email: `ada@${DOMAIN}`,
    name: "Ada Nwosu",
    short: "Ada",
    role: "Follow-up volunteer",
    sees: "Just the visitors she's been given to call, with a simple list of who to contact today.",
  },
  leader: {
    email: `kunle@${DOMAIN}`,
    name: "Kunle Coker",
    short: "Kunle",
    role: "Home cell leader",
    sees: "His home cells: members, weekly attendance and reports, and who hasn't been seen lately.",
  },
} as const;
export type Persona = keyof typeof PERSONAS;
export const isPersona = (v: string): v is Persona => Object.hasOwn(PERSONAS, v);

/** The live demo church, if it has been built. */
export async function demoChurch() {
  const [org] = await db()
    .select({ id: organizations.id, slug: organizations.slug, builtAt: organizations.createdAt })
    .from(organizations)
    .where(and(eq(organizations.isDemo, true), eq(organizations.slug, DEMO_SLUG)))
    .limit(1);
  return org ?? null;
}

/** True while a build has started in the last 10 minutes (so visitors don't start another). */
async function buildInProgress() {
  const [b] = await db()
    .select({ id: organizations.id })
    .from(organizations)
    .where(and(like(organizations.slug, `${TEMP_PREFIX}%`), sql`${organizations.createdAt} > now() - interval '10 minutes'`))
    .limit(1);
  return !!b;
}

/**
 * Builds a fresh demo church under a temporary address, then swaps it in for the old one in one
 * transaction, so people looking around never see a gap. Their sessions carry on: the personas'
 * accounts are reused, and they join the new church.
 */
export async function rebuildDemo(opts: { people?: number } = {}) {
  const started = Date.now();
  // Clear away any build that never finished.
  await runAsSystem((tx) => tx.delete(organizations).where(and(like(organizations.slug, `${TEMP_PREFIX}%`), lt(organizations.createdAt, sql`now() - interval '1 hour'`))));
  const temp = `${TEMP_PREFIX}${randomToken(6).toLowerCase().replace(/[^a-z0-9]/g, "")}`;
  // Nobody signs in to a persona with a password: the hash is of a random value nobody keeps.
  const hash = await hashPassword(randomToken());
  const built = await buildGraceCity({ slug: temp, domain: DOMAIN, hash, people: opts.people, demo: true });
  await runAsSystem(async (tx) => {
    const [taken] = await tx.select({ id: organizations.id }).from(organizations).where(and(eq(organizations.slug, DEMO_SLUG), eq(organizations.isDemo, false)));
    if (taken) throw new Error(`A real church already uses the address "${DEMO_SLUG}"`);
    await tx.delete(organizations).where(eq(organizations.isDemo, true));
    await tx.update(organizations).set({ slug: DEMO_SLUG, isDemo: true, createdAt: new Date() }).where(eq(organizations.id, built.orgId));
  });
  return { orgId: built.orgId, people: built.people, seconds: Math.round((Date.now() - started) / 100) / 10 };
}

/**
 * The demo church, building it first if it doesn't exist yet (only the very first visitor waits).
 * Returns null while someone else's build is still running.
 */
export async function ensureDemo() {
  const church = await demoChurch();
  if (church) return church;
  if (await buildInProgress()) return null;
  await rebuildDemo();
  return demoChurch();
}

/** The account a visitor is signed in to for a persona. */
export async function personaUser(persona: Persona) {
  const [u] = await db()
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.email, PERSONAS[persona].email), eq(users.isDemo, true)))
    .limit(1);
  return u?.id ?? null;
}
