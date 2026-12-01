import { ChevronLeft } from "lucide-react";
import Link from "next/link";
import { AccessDenied } from "@/components/app/access-denied";
import { ImportWizard } from "@/components/people/import-wizard";
import { Card, PageHeader } from "@/components/ui/primitives";
import { requireOrgPage } from "@/server/authz/context";

export const metadata = { title: "Import people" };

export default async function ImportPage({ params }: { params: Promise<{ org: string }> }) {
  const { org } = await params;
  const ctx = await requireOrgPage(org);
  if (!ctx.can("people.create")) return <AccessDenied what="importing people" />;
  return (
    <div className="animate-rise">
      <Link href={`/w/${org}/people`} className="mb-4 inline-flex items-center gap-1 text-[13px] font-medium text-sand-500 hover:text-ink">
        <ChevronLeft className="size-4" /> People
      </Link>
      <PageHeader title="Import people" description="Upload a CSV. We'll check every row and show you a preview before anything is saved." />
      <Card className="p-5 sm:p-6">
        <ImportWizard slug={org} />
      </Card>
    </div>
  );
}
