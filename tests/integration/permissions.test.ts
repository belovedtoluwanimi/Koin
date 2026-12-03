/** Role-based access, granular overrides, custom roles, and privilege-escalation guards. */
import { beforeAll, describe, expect, it } from "vitest";
import { loadOrgContext, effectivePermissions } from "@/server/authz/context";
import { ForbiddenError } from "@/server/errors";
import * as admin from "@/server/services/admin";
import * as billing from "@/server/services/billing";
import * as care from "@/server/services/care";
import * as fu from "@/server/services/followup";
import * as groups from "@/server/services/groups";
import * as peopleSvc from "@/server/services/people";
import * as prayer from "@/server/services/prayer";
import * as disc from "@/server/services/discipleship";
import { listAuditLog } from "@/server/services/audit";
import { makeChurch, type TestChurch } from "../support/factory";

let C: TestChurch;
let personId: string;

beforeAll(async () => {
  C = await makeChurch("Permissions");
  personId = (await peopleSvc.createPerson(C.owner, { firstName: "Sarah", lastName: "Johnson" })).id;
});

describe("effectivePermissions", () => {
  it("combines role, grants and revocations; owners get everything", () => {
    const p = effectivePermissions({ isOwner: false, rolePermissions: ["people.view", "care.view"], granted: ["prayer.view"], revoked: ["care.view"] });
    expect([...p].sort()).toEqual(["people.view", "prayer.view"]);
    expect(effectivePermissions({ isOwner: true, rolePermissions: [], granted: [], revoked: ["audit.view"] }).has("audit.view")).toBe(true);
    expect(effectivePermissions({ isOwner: false, rolePermissions: ["not.a.permission"], granted: [], revoked: [] }).size).toBe(0);
  });
});

describe("built-in roles", () => {
  it("Follow-Up Leader: follow-up yes; care, prayer management, admin no", async () => {
    const f = await C.member("followup_leader", "John");
    expect(f.can("followup.view")).toBe(true);
    await expect(fu.listJourney(f)).resolves.toBeTruthy();
    await expect(care.listCases(f)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(admin.listTeam(f)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(admin.saveRole(f, null, { name: "Sneaky", permissions: ["care.view_all"] })).rejects.toBeInstanceOf(ForbiddenError);
    await expect(peopleSvc.exportPeopleCsv(f)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(listAuditLog(f)).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("Prayer Team: prayer yes; people directory and care no", async () => {
    const p = await C.member("prayer_team");
    await expect(prayer.listPrayer(p)).resolves.toBeTruthy();
    await expect(peopleSvc.listPeople(p)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(care.listCases(p)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(fu.listJourney(p)).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("Care Team only sees cases assigned to them", async () => {
    const careUser = await C.member("care_team");
    const other = await care.createCase(C.owner, { personId, title: "Someone else's case", category: "health" });
    const mine = await care.createCase(C.owner, { personId, title: "Mine", category: "grief", assignedToId: careUser.userId });
    const list = await care.listCases(careUser);
    expect(list.map((c) => c.id)).toContain(mine.id);
    expect(list.map((c) => c.id)).not.toContain(other.id);
    await expect(care.getCase(careUser, other.id)).rejects.toThrow(/couldn't find/);
    await expect(care.assignCase(careUser, mine.id, careUser.userId)).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("Discipleship Leader manages pathways but not care or prayer", async () => {
    const d = await C.member("discipleship_leader");
    const id = await disc.savePathway(d, null, { name: "Next Steps", steps: [{ title: "Baptism" }] });
    expect(id).toBeTruthy();
    await expect(care.listCases(d)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(prayer.assignPrayer(d, id, [d.userId])).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("Group Leader sees only the groups they lead", async () => {
    const leader = await C.member("group_leader");
    const theirs = await groups.saveGroup(C.owner, null, { name: "Leaders Group", leaderId: leader.userId });
    const notTheirs = await groups.saveGroup(C.owner, null, { name: "Other Group" });
    const visible = (await groups.listGroups(leader)).map((g) => g.id);
    expect(visible).toContain(theirs);
    expect(visible).not.toContain(notTheirs);
    await expect(groups.getGroup(leader, notTheirs)).rejects.toThrow(/couldn't find/);
    // Adding members needs directory access; leaders take attendance for their own group…
    await expect(groups.addGroupMembers(leader, theirs, [personId])).rejects.toBeInstanceOf(ForbiddenError);
    await groups.addGroupMembers(C.owner, theirs, [personId]);
    expect(await groups.recordGroupAttendance(leader, theirs, "2026-11-28", [personId])).toBe(1);
    // …but cannot reassign who leads it.
    await expect(groups.saveGroup(leader, theirs, { name: "Leaders Group", leaderId: C.owner.userId })).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("Pastor can do pastoral work but not administer the team", async () => {
    const pastor = await C.member("pastor");
    await expect(care.listCases(pastor)).resolves.toBeTruthy();
    await expect(admin.listTeam(pastor)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(billing.billingOverview(pastor)).rejects.toBeInstanceOf(ForbiddenError);
  });
});

describe("custom roles and per-member overrides", () => {
  it("admin creates a custom role; members get exactly its permissions", async () => {
    const roleId = await admin.saveRole(C.owner, null, { name: "Hospitality", permissions: ["people.view", "followup.view", "bogus.permission"] });
    const h = await C.member(roleId);
    expect([...h.permissions].sort()).toEqual(["followup.view", "people.view"]);
    await expect(fu.createVisitor(h, { firstName: "X" })).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("revoking a single permission takes effect immediately", async () => {
    const f = await C.member("followup_leader", "Revoked");
    const team = await admin.listTeam(C.owner);
    const m = team.members.find((x) => x.userId === f.userId)!;
    await admin.setMemberOverrides(C.owner, m.membershipId, ["prayer.view"], ["followup.assign"]);
    const reloaded = (await loadOrgContext(f.user, C.slug))!;
    expect(reloaded.can("followup.assign")).toBe(false);
    expect(reloaded.can("prayer.view")).toBe(true);
  });

  it("role changes are written to the audit log", async () => {
    const g = await C.member("group_leader", "Auditee");
    const team = await admin.listTeam(C.owner);
    const m = team.members.find((x) => x.userId === g.userId)!;
    await admin.changeMemberRole(C.owner, m.membershipId, C.roleIds.followup_leader);
    const log = await listAuditLog(C.owner);
    expect(log.some((e) => e.action === "user.role_changed" && e.summary.includes("from Group Leader to Follow-Up Leader"))).toBe(true);
  });
});

describe("privilege escalation", () => {
  it("a role manager cannot grant permissions they don't hold", async () => {
    const roleId = await admin.saveRole(C.owner, null, { name: "Role Admin", permissions: ["roles.manage", "users.manage", "people.view"] });
    const ra = await C.member(roleId);
    await expect(admin.saveRole(ra, null, { name: "Escalate", permissions: ["care.private_notes"] })).rejects.toThrow(/can't grant/);
    await expect(admin.inviteMember(ra, { email: "new@example.test", roleId: C.roleIds.pastor })).rejects.toThrow(/can't grant/);
    await expect(admin.inviteMember(ra, { email: "new2@example.test", roleId: C.roleIds.owner })).rejects.toThrow(/Only an owner/);
    const team = await admin.listTeam(ra);
    const self = team.members.find((x) => x.userId === ra.userId)!;
    await expect(admin.changeMemberRole(ra, self.membershipId, C.roleIds.pastor)).rejects.toThrow(/your own access/);
    const owner = team.members.find((x) => x.isOwner)!;
    await expect(admin.setMemberStatus(ra, owner.membershipId, "removed")).rejects.toThrow(/Only an owner/);
  });

  it("the Owner role cannot be edited and the last owner cannot be removed", async () => {
    await expect(admin.saveRole(C.owner, C.roleIds.owner, { name: "Owner", permissions: [] })).rejects.toBeInstanceOf(ForbiddenError);
    const otherAdmin = await C.member("owner", "Second Owner");
    const team = await admin.listTeam(otherAdmin);
    const first = team.members.find((x) => x.userId === C.owner.userId)!;
    // Two owners: demoting one is fine; demoting the final one is not.
    await admin.changeMemberRole(otherAdmin, first.membershipId, C.roleIds.pastor);
    const me = (await admin.listTeam(otherAdmin)).members.find((x) => x.userId === otherAdmin.userId)!;
    const pastorCtx = (await loadOrgContext(C.owner.user, C.slug))!;
    await expect(admin.setMemberStatus(pastorCtx, me.membershipId, "removed")).rejects.toBeInstanceOf(ForbiddenError);
    // restore
    await admin.changeMemberRole(otherAdmin, first.membershipId, C.roleIds.owner);
  });

  it("removed and suspended members lose access entirely", async () => {
    const f = await C.member("followup_leader", "Leaver");
    const m = (await admin.listTeam(C.owner)).members.find((x) => x.userId === f.userId)!;
    await admin.setMemberStatus(C.owner, m.membershipId, "suspended");
    expect(await loadOrgContext(f.user, C.slug)).toBeNull();
  });
});
