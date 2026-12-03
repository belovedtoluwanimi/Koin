import { redirect } from "next/navigation";
import { ResendVerification } from "@/components/auth/forms";
import { Shell } from "@/components/shell/shell";
import { WorkspaceProvider } from "@/components/shell/workspace-context";
import { fileUrl } from "@/lib/files";
import { listMyOrganizations, requireOrgPage } from "@/server/authz/context";
import { unreadCount } from "@/server/services/notifications";

export default async function WorkspaceLayout({ children, params }: { children: React.ReactNode; params: Promise<{ org: string }> }) {
  const { org: slug } = await params;
  const ctx = await requireOrgPage(slug);
  if (!ctx.org.onboarded && ctx.can("organization.manage")) redirect(`/w/${slug}/setup`);
  const [orgs, unread] = await Promise.all([listMyOrganizations(ctx.user.id), unreadCount(ctx)]);
  const toOrg = (o: { slug: string; name: string; logoFileId: string | null }) => ({ slug: o.slug, name: o.name, logoUrl: fileUrl(o.logoFileId) });

  return (
    <WorkspaceProvider
      value={{ slug: ctx.org.slug, name: ctx.org.name, permissions: [...ctx.permissions], userName: ctx.user.name, userId: ctx.user.id, timezone: ctx.org.timezone }}
    >
      <Shell
        org={toOrg(ctx.org)}
        orgs={orgs.map(toOrg)}
        unread={unread}
        banner={
          !ctx.user.emailVerified ? (
            <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1 border-t border-warning/20 bg-warning-soft px-4 py-2 text-center text-[13px] text-warning">
              <span>Please confirm your email address ({ctx.user.email}).</span>
              <ResendVerification />
            </div>
          ) : null
        }
      >
        {children}
      </Shell>
    </WorkspaceProvider>
  );
}
