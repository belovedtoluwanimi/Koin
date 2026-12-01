import { ChevronLeft } from "lucide-react";
import Link from "next/link";
import { AccessDenied } from "@/components/app/access-denied";
import { PathwayEditor } from "@/components/discipleship/pathway-editor";
import { Card, PageHeader } from "@/components/ui/primitives";
import { requireOrgPage } from "@/server/authz/context";

export const metadata = { title: "New pathway" };

export default async function NewPathwayPage({ params }: { params: Promise<{ org: string }> }) {
  const { org } = await params;
  const ctx = await requireOrgPage(org);
  if (!ctx.can("discipleship.manage")) return <AccessDenied what="managing pathways" />;
  return (
    <div className="mx-auto max-w-3xl animate-rise">
      <Link href={`/w/${org}/discipleship`} className="mb-4 inline-flex items-center gap-1 text-[13px] font-medium text-sand-500 hover:text-ink">
        <ChevronLeft className="size-4" /> Discipleship
      </Link>
      <PageHeader title="New pathway" description="Lay out the steps you'll walk people through." />
      <Card className="p-5 sm:p-6">
        <PathwayEditor slug={org} id={null} />
      </Card>
    </div>
  );
}
