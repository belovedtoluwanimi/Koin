import { ChevronLeft } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AccessDenied } from "@/components/app/access-denied";
import { PathwayEditor } from "@/components/discipleship/pathway-editor";
import { Card, PageHeader } from "@/components/ui/primitives";
import { requireOrgPage } from "@/server/authz/context";
import { getPathway } from "@/server/services/discipleship";

export const metadata = { title: "Edit pathway" };

export default async function EditPathwayPage({ params }: { params: Promise<{ org: string; id: string }> }) {
  const { org, id } = await params;
  const ctx = await requireOrgPage(org);
  if (!ctx.can("discipleship.manage")) return <AccessDenied what="managing pathways" />;
  const data = await getPathway(ctx, id).catch(() => null);
  if (!data) notFound();
  return (
    <div className="mx-auto max-w-3xl animate-rise">
      <Link href={`/w/${org}/discipleship/${id}`} className="mb-4 inline-flex items-center gap-1 text-[13px] font-medium text-sand-500 hover:text-ink">
        <ChevronLeft className="size-4" /> {data.pathway.name}
      </Link>
      <PageHeader title="Edit pathway" />
      <Card className="p-5 sm:p-6">
        <PathwayEditor slug={org} id={id} defaults={{ name: data.pathway.name, description: data.pathway.description, steps: data.steps }} />
      </Card>
    </div>
  );
}
