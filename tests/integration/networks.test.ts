/** Networks (branches): churches join only with their own administrator's agreement, and admins see counts only. */
import { and, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { runInTenant } from "@/server/db";
import { auditLogs, subscriptions } from "@/server/db/schema";
import { createPerson } from "@/server/services/people";
import * as networks from "@/server/services/networks";
import { makeChurch } from "../support/factory";

const auditActions = (orgId: string) =>
  runInTenant(orgId, null, async (tx) => (await tx.select({ action: auditLogs.action }).from(auditLogs).where(and(eq(auditLogs.organizationId, orgId)))).map((a) => a.action));

describe("networks", () => {
  it("lets a church start a network, other churches join by link, and shows combined counts only", async () => {
    const A = await makeChurch("Network Main");
    const B = await makeChurch("Network Branch");
    // Branches come with Growth and above: a Free church can't start one.
    await expect(networks.createNetwork(A.owner, "Too Early")).rejects.toThrow(/Growth and above/);
    for (const C of [A, B]) await runInTenant(C.orgId, null, (tx) => tx.update(subscriptions).set({ planCode: "growth" }).where(eq(subscriptions.organizationId, C.orgId)));
    await createPerson(A.owner, { firstName: "Zebedee", lastName: "Unforgettable", status: "member" });
    await createPerson(A.owner, { firstName: "Amaka", status: "visitor" });
    await createPerson(B.owner, { firstName: "Bolanle", status: "member" });

    // Only a church's administrators can start or join one.
    const usher = await A.member("followup_team");
    await expect(networks.createNetwork(usher, "Nope")).rejects.toThrow(/permission/);
    await expect(networks.createNetwork(A.owner, " ")).rejects.toThrow();

    const created = await networks.createNetwork(A.owner, "Grace Churches");
    const n = (await networks.networkForAdmin(A.owner.userId, created.slug))!;
    expect(n.name).toBe("Grace Churches");
    await expect(networks.createNetwork(A.owner, "Second")).rejects.toThrow(/already part of a network/);

    // B's owner isn't an admin: the network looks like it doesn't exist to them.
    expect(await networks.networkForAdmin(B.owner.userId, n.slug)).toBeNull();
    expect(await networks.networkByToken("not-a-real-token")).toBeNull();
    const bUsher = await B.member("followup_team");
    await expect(networks.joinNetwork(bUsher, n.joinToken)).rejects.toThrow(/permission/);
    await networks.joinNetwork(B.owner, n.joinToken);
    expect((await networks.churchNetwork(B.owner))?.name).toBe("Grace Churches");
    expect(await auditActions(B.orgId)).toContain("network.joined");

    // Counts per church and in total; nothing that identifies a person.
    const { rows, total } = await networks.networkOverview(n);
    expect(rows.map((r) => r.id).sort()).toEqual([A.orgId, B.orgId].sort());
    expect(rows.find((r) => r.id === A.orgId)).toMatchObject({ people: 2, newPeople: 2 });
    expect(rows.find((r) => r.id === B.orgId)).toMatchObject({ people: 1 });
    expect(total).toMatchObject({ churches: 2, people: 3, newPeople: 3 });
    expect(JSON.stringify({ rows, total })).not.toMatch(/Zebedee|Unforgettable|Amaka|Bolanle/);

    // Admins: only people on one of the network's teams (so this can't probe for accounts).
    await expect(networks.addAdmin(A.owner.userId, n.id, "someone.else@example.test")).rejects.toThrow(/team of one of the network's churches/);
    await expect(networks.addAdmin(B.owner.userId, n.id, B.owner.user.email)).rejects.toThrow(/permission/);
    expect(await networks.addAdmin(A.owner.userId, n.id, B.owner.user.email)).toBe(B.owner.user.name);
    expect(await networks.networkForAdmin(B.owner.userId, n.slug)).not.toBeNull();
    expect((await networks.myNetworks(B.owner.userId)).map((x) => x.slug)).toEqual([n.slug]);
    await networks.removeAdmin(A.owner.userId, n.id, B.owner.userId);
    await expect(networks.removeAdmin(A.owner.userId, n.id, A.owner.userId)).rejects.toThrow(/at least one admin/);

    // A new link stops the old one working.
    await networks.newJoinLink(A.owner.userId, n.id);
    expect(await networks.networkByToken(n.joinToken)).toBeNull();

    // An admin can take a church out; a church can leave on its own.
    await networks.removeChurch(A.owner.userId, n.id, B.orgId);
    expect(await networks.churchNetwork(B.owner)).toBeNull();
    expect(await auditActions(B.orgId)).toContain("network.removed");
    await networks.leaveNetwork(A.owner);
    expect((await networks.networkOverview(n)).rows).toEqual([]);
    expect(await auditActions(A.orgId)).toEqual(expect.arrayContaining(["network.created", "network.left"]));
  });
});
