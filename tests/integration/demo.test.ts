/** The public demo church: read-only for everyone (down to the database), and rebuilt without a gap. */
import { eq } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";
import { isReadOnlyError, runAsSystem, runInTenant } from "@/server/db";
import { organizationMemberships, organizations, people, prayerRequests, users } from "@/server/db/schema";

// act() asks who is signed in; stand in a demo persona.
const signedIn: { user: { id: string; email: string; name: string; emailVerified: boolean; isDemo?: boolean } | null } = { user: null };
vi.mock("@/server/auth/session", async (orig) => ({
  ...(await orig<typeof import("@/server/auth/session")>()),
  getSessionUser: async () => signedIn.user,
}));

const { act, DEMO_MESSAGE } = await import("@/server/action");
const { loadOrgContext } = await import("@/server/authz/context");
const demo = await import("@/server/demo/demo");

const countIn = (orgId: string) =>
  runInTenant(orgId, null, async (tx) => (await tx.select({ id: people.id }).from(people).where(eq(people.organizationId, orgId))).length);

describe("public demo", () => {
  it("builds a read-only church the personas can look around, and rebuilds it without a gap", { timeout: 120_000 }, async () => {
    const first = await demo.rebuildDemo({ people: 400 });
    const church = (await demo.demoChurch())!;
    expect(church).toMatchObject({ id: first.orgId, slug: "demo" });
    expect(await countIn(church.id)).toBe(400);

    // Postgres refuses any write to the demo church, whoever asks.
    const write = runInTenant(church.id, null, (tx) => tx.insert(prayerRequests).values({ organizationId: church.id, body: "Should never be saved" }));
    const err = await write.catch((e: unknown) => e);
    expect(isReadOnlyError(err)).toBe(true);

    // The pastor persona: a demo account, a member of the demo church, reading works and writing doesn't.
    const pastorId = (await demo.personaUser("pastor"))!;
    const [pastor] = await runAsSystem((tx) => tx.select().from(users).where(eq(users.id, pastorId)));
    expect(pastor).toMatchObject({ isDemo: true, email: "david@gracecity.example" });
    const session = { id: pastor!.id, email: pastor!.email, name: pastor!.name, emailVerified: true, isDemo: true };
    const ctx = (await loadOrgContext(session, "demo"))!;
    expect(ctx.org.demo).toBe(true);
    expect(ctx.can("people.view")).toBe(true);
    expect(await ctx.run(async (tx) => (await tx.select({ id: people.id }).from(people).limit(5)).length)).toBe(5);
    await expect(ctx.run((tx) => tx.update(people).set({ city: "Changed" }).where(eq(people.organizationId, church.id)))).rejects.toSatisfy(isReadOnlyError);

    // Every action turns a persona away before doing anything, with a clear message.
    signedIn.user = session;
    let ran = false;
    expect(await act(async () => void (ran = true))).toEqual({ error: DEMO_MESSAGE });
    expect(ran).toBe(false);
    // A database refusal (e.g. a public form on the demo church) reads the same.
    signedIn.user = null;
    expect(await act(() => runInTenant(church.id, null, (tx) => tx.delete(people).where(eq(people.organizationId, church.id))).then(() => undefined))).toEqual({ error: DEMO_MESSAGE });
    expect(await countIn(church.id)).toBe(400);

    // The nightly rebuild swaps in a fresh church at the same address; the personas carry on.
    const second = await demo.rebuildDemo({ people: 300 });
    expect(second.orgId).not.toBe(first.orgId);
    const swapped = (await demo.demoChurch())!;
    expect(swapped.id).toBe(second.orgId);
    expect(await runAsSystem((tx) => tx.select().from(organizations).where(eq(organizations.id, first.orgId)))).toEqual([]);
    expect(await countIn(swapped.id)).toBe(300);
    expect(await demo.personaUser("pastor")).toBe(pastorId);
    const members = await runAsSystem((tx) => tx.select().from(organizationMemberships).where(eq(organizationMemberships.userId, pastorId)));
    expect(members.map((m) => m.organizationId)).toEqual([swapped.id]);
    expect((await loadOrgContext(session, "demo"))?.orgId).toBe(swapped.id);
  });

  it("knows its three personas", () => {
    expect(Object.keys(demo.PERSONAS)).toEqual(["pastor", "followup", "leader"]);
    expect(demo.isPersona("pastor")).toBe(true);
    expect(demo.isPersona("constructor")).toBe(false);
  });
});
