import type { Metadata } from "next";
import { AccessDenied } from "@/components/app/access-denied";
import { CreateRoleButton, RolesList } from "@/components/admin/roles";
import { PageHeader } from "@/components/ui/primitives";
import { requireOrgPage } from "@/server/authz/context";
import { listRoles } from "@/server/services/admin";

export const metadata: Metadata = { title: "Roles & Permissions" };

export default async function RolesPage({ params }: { params: Promise<{ org: string }> }) {
  const { org } = await params;
  const ctx = await requireOrgPage(org);
  if (!ctx.can("roles.manage")) return <AccessDenied what="roles and permissions" />;
  const roles = await listRoles(ctx);
  const perms = [...ctx.permissions];
  return (
    <>
      <PageHeader
        eyebrow="Administration"
        title="Roles & Permissions"
        description="Roles give your team the right access for their ministry. Sensitive areas like private pastoral notes stay restricted unless you grant them."
        actions={<CreateRoleButton slug={org} viewerPerms={perms} viewerIsOwner={ctx.membership.isOwner} />}
      />
      <RolesList slug={org} roles={roles} viewerPerms={perms} viewerIsOwner={ctx.membership.isOwner} />
    </>
  );
}
