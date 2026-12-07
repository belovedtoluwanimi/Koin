import { ChevronLeft } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AccessDenied } from "@/components/app/access-denied";
import { ReportForm } from "@/components/groups/report-form";
import { Card, PageHeader } from "@/components/ui/primitives";
import { formatDayMonth } from "@/lib/dates";
import { requireOrgPage } from "@/server/authz/context";
import { ForbiddenError, NotFoundError } from "@/server/errors";
import { getReportForm } from "@/server/services/group-reports";

export const metadata = { title: "Weekly report" };

export default async function GroupReportPage({ params, searchParams }: { params: Promise<{ org: string; id: string }>; searchParams: Promise<{ date?: string }> }) {
  const { org, id } = await params;
  const { date } = await searchParams;
  const ctx = await requireOrgPage(org);
  let data;
  try {
    data = await getReportForm(ctx, id, date);
  } catch (e) {
    if (e instanceof NotFoundError) notFound();
    if (e instanceof ForbiddenError) return <AccessDenied what="this group's report" />;
    throw e;
  }
  const r = data.report;
  return (
    <div className="mx-auto max-w-2xl animate-rise">
      <Link href={`/w/${org}/groups/${id}`} className="mb-4 inline-flex items-center gap-1 text-[13px] font-medium text-sand-500 hover:text-ink">
        <ChevronLeft className="size-4" /> {data.group.name}
      </Link>
      <PageHeader title="Weekly report" description={`${data.group.name} · meeting on ${formatDayMonth(data.meetingDate)}`} />
      <Card className="p-5 sm:p-6">
        <ReportForm
          key={data.meetingDate}
          slug={org}
          groupId={id}
          meetingDate={data.meetingDate}
          today={data.today}
          members={data.members.map((m) => ({ id: m.id, name: `${m.firstName} ${m.lastName}`.trim() }))}
          alreadySent={!!r}
          existingVisitors={(r?.visitors ?? []).map((v) => v.name)}
          initial={{
            met: r?.met ?? true,
            present: data.present,
            visitors: [],
            testimonies: r?.testimonies ?? "",
            prayerPoints: r?.prayerPoints ?? "",
            offering: r?.offeringMinor ? String(r.offeringMinor / 100) : "",
            notes: r?.notes ?? "",
            needsAttention: r?.needsAttention ?? "",
          }}
        />
      </Card>
    </div>
  );
}
