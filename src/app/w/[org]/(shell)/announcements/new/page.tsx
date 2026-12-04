import { ChevronLeft } from "lucide-react";
import Link from "next/link";
import { AccessDenied } from "@/components/app/access-denied";
import { AnnouncementComposer } from "@/components/announcements/composer";
import { PageHeader } from "@/components/ui/primitives";
import { requireOrgPage } from "@/server/authz/context";
import { audienceOptions } from "@/server/services/broadcasts";
import { runInTenant } from "@/server/db";
import { groups, integrations } from "@/server/db/schema";
import { and, eq, isNull } from "drizzle-orm";

export const metadata = { title: "New announcement" };

export default async function NewAnnouncementPage({ params }: { params: Promise<{ org: string }> }) {
  const { org } = await params;
  const ctx = await requireOrgPage(org);
  if (!ctx.can("announcements.manage")) return <AccessDenied what="posting announcements" />;
  const canWhatsApp = ctx.can("messages.send") && ctx.can("messages.manage");
  const [options, extra] = await Promise.all([
    canWhatsApp ? audienceOptions(ctx) : { tags: [] as string[] },
    runInTenant(ctx.orgId, ctx.userId, async (tx) => {
      const gs = await tx.select({ id: groups.id, name: groups.name, kind: groups.kind }).from(groups).where(and(eq(groups.organizationId, ctx.orgId), isNull(groups.deletedAt), eq(groups.isActive, true))).orderBy(groups.name);
      const [wa] = await tx.select({ status: integrations.status }).from(integrations).where(and(eq(integrations.organizationId, ctx.orgId), eq(integrations.provider, "whatsapp")));
      return { groups: gs, waConnected: wa?.status === "connected" };
    }),
  ]);
  return (
    <div className="animate-rise">
      <Link href={`/w/${org}/announcements`} className="mb-4 inline-flex items-center gap-1 text-[13px] font-medium text-sand-500 hover:text-ink">
        <ChevronLeft className="size-4" /> Announcements
      </Link>
      <PageHeader title="New announcement" description="Write it once: your team sees it in KOIN, and members can get it on WhatsApp with the picture." />
      <AnnouncementComposer slug={org} church={ctx.org.name} canWhatsApp={canWhatsApp} waConnected={extra.waConnected} groups={canWhatsApp ? extra.groups : []} tags={options.tags} />
    </div>
  );
}
