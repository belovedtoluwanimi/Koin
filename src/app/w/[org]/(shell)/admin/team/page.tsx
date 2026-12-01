import type { Metadata } from "next";
import { AccessDenied } from "@/components/app/access-denied";
import { InviteDialog, TeamManager } from "@/components/admin/team";
import { PageHeader } from "@/components/ui/primitives";
import { plural } from "@/lib/utils";
import { requireOrgPage } from "@/server/authz/context";
import { listRoles, listTeam } from "@/server/services/admin";

export const metadata: Metadata = { title: "Team" };

export default async function TeamPage({ params }: { params: Promise<{ org: string }> }) {
  const { org } = await params;
  const ctx = await requireOrgPage(org);
  if (!ctx.can("users.manage")) return <AccessDenied what="team management" />;
  const [{ members, pending }, roles] = await Promise.all([listTeam(ctx), listRoles(ctx)]);
  const active = members.filter((m) => m.status === "active").length;
  return (
    <>
      <PageHeader
        eyebrow="Administration"
        title="Team"
        description={`${plural(active, "person", "people")} serving through KOIN at ${ctx.org.name}. Everyone sees only what their role allows.`}
        actions={<InviteDialog slug={org} roles={roles} viewerIsOwner={ctx.membership.isOwner} />}
      />
      <TeamManager
        slug={org}
        members={members}
        pending={pending}
        roles={roles}
        selfUserId={ctx.userId}
        viewerIsOwner={ctx.membership.isOwner}
        canRoles={ctx.can("roles.manage")}
        canPerms={ctx.can("permissions.manage")}
      />
    </>
  );
}
