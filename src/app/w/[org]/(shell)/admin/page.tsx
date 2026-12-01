import { redirect } from "next/navigation";
import { ADMIN_NAV, visible } from "@/lib/nav";
import { requireOrgPage } from "@/server/authz/context";
import { AccessDenied } from "@/components/app/access-denied";

export default async function AdminIndex({ params }: { params: Promise<{ org: string }> }) {
  const { org } = await params;
  const ctx = await requireOrgPage(org);
  const first = visible(ADMIN_NAV, new Set(ctx.permissions))[0];
  if (!first) return <AccessDenied what="administration" />;
  redirect(`/w/${org}${first.href}`);
}
