import { ChevronLeft } from "lucide-react";
import Link from "next/link";
import { AccessDenied } from "@/components/app/access-denied";
import { NewCaseForm } from "@/components/care/case-forms";
import { Card, PageHeader } from "@/components/ui/primitives";
import { requireOrgPage } from "@/server/authz/context";
import { displayName, getPersonProfile, listAssignableTeam } from "@/server/services/people";

export const metadata = { title: "Open care case" };

export default async function NewCasePage({ params, searchParams }: { params: Promise<{ org: string }>; searchParams: Promise<{ person?: string }> }) {
  const { org } = await params;
  const { person } = await searchParams;
  const ctx = await requireOrgPage(org);
  if (!ctx.can("care.create")) return <AccessDenied what="opening care cases" />;
  const [team, initial] = await Promise.all([
    listAssignableTeam(ctx),
    person && ctx.can("people.view") ? getPersonProfile(ctx, person).catch(() => null) : null,
  ]);
  return (
    <div className="mx-auto max-w-2xl animate-rise">
      <Link href={`/w/${org}/care`} className="mb-4 inline-flex items-center gap-1 text-[13px] font-medium text-sand-500 hover:text-ink">
        <ChevronLeft className="size-4" /> Care
      </Link>
      <PageHeader title="Open a care case" description="Make sure someone walks with them through this season." />
      <Card className="p-5 sm:p-6">
        <NewCaseForm
          slug={org}
          person={initial ? { id: initial.person.id, name: displayName(initial.person), detail: initial.person.phone ?? "" } : null}
          team={team}
          canAssign={ctx.can("care.assign")}
          canPrivate={ctx.can("care.private_notes")}
        />
      </Card>
    </div>
  );
}
