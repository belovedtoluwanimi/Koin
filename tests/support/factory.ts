import { eq } from "drizzle-orm";
import type { SystemRoleKey } from "@/lib/permissions";
import { hashPassword } from "@/server/auth/crypto";
import { loadOrgContext, type OrgContext } from "@/server/authz/context";
import { db, runAsSystem } from "@/server/db";
import { organizationMemberships, roles, users } from "@/server/db/schema";
import { createOrganization } from "@/server/services/organizations";

let counter = 0;
const uniq = () => `${Date.now().toString(36)}${(counter++).toString(36)}`;
let pwHash: Promise<string> | undefined;

export async function makeUser(name = "Test User") {
  pwHash ??= hashPassword("correct horse battery staple");
  const email = `${name.toLowerCase().replace(/\W+/g, ".")}.${uniq()}@example.test`;
  const [u] = await db().insert(users).values({ email, name, passwordHash: await pwHash, emailVerifiedAt: new Date() }).returning();
  return { id: u!.id, email: u!.email, name: u!.name, emailVerified: true };
}

export type TestChurch = {
  orgId: string;
  slug: string;
  owner: OrgContext;
  roleIds: Record<SystemRoleKey, string>;
  member: (role: SystemRoleKey | string, name?: string) => Promise<OrgContext>;
};

export async function makeChurch(name = "Church"): Promise<TestChurch> {
  const ownerUser = await makeUser(`${name} Owner`);
  const org = await createOrganization(ownerUser.id, { name: `${name} ${uniq()}`, withPathway: true });
  const owner = (await loadOrgContext(ownerUser, org.slug))!;
  return {
    orgId: org.id,
    slug: org.slug,
    owner,
    roleIds: org.roleIds,
    async member(role, memberName) {
      const u = await makeUser(memberName ?? `${name} ${role}`);
      const roleId = role in org.roleIds ? org.roleIds[role as SystemRoleKey] : role;
      await runAsSystem((tx) => tx.insert(organizationMemberships).values({ organizationId: org.id, userId: u.id, roleId }));
      return (await loadOrgContext(u, org.slug))!;
    },
  };
}

export async function roleIdByName(orgId: string, name: string) {
  const [r] = await runAsSystem((tx) => tx.select({ id: roles.id }).from(roles).where(eq(roles.organizationId, orgId)));
  return r?.id ?? name;
}
