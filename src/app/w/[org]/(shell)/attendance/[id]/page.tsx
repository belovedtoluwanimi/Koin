import { ChevronLeft } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import QRCode from "qrcode";
import { AccessDenied } from "@/components/app/access-denied";
import { CheckinCard } from "@/components/attendance/checkin-card";
import { HeadcountForm, MarkGroupForm } from "@/components/attendance/attendance-forms";
import { RollCall } from "@/components/attendance/roll-call";
import { Avatar, Card, CardHeader, PageHeader } from "@/components/ui/primitives";
import { formatDate, plural } from "@/lib/utils";
import { requireOrgPage } from "@/server/authz/context";
import { NotFoundError } from "@/server/errors";
import { getOccurrence, occurrenceTotal, rollCallGroups, rollCallRoster } from "@/server/services/attendance";
import { checkinStatus } from "@/server/services/checkin";
import { appUrl } from "@/server/email";
import { displayName } from "@/server/services/people";

export const metadata = { title: "Roll-call" };

export default async function OccurrencePage({ params }: { params: Promise<{ org: string; id: string }> }) {
  const { org, id } = await params;
  const ctx = await requireOrgPage(org);
  if (!ctx.canAny("attendance.view", "attendance.record")) return <AccessDenied what="attendance" />;
  let occ;
  try {
    occ = await getOccurrence(ctx, id);
  } catch (e) {
    if (e instanceof NotFoundError) notFound();
    throw e;
  }
  const canRecord = ctx.can("attendance.record");
  const [roster, groups, checkin] = canRecord ? await Promise.all([rollCallRoster(ctx), rollCallGroups(ctx), checkinStatus(ctx, occ.id)]) : [[], [], null];
  const checkinUrl = checkin?.token ? appUrl(`/c/${org}/checkin/${checkin.token}`) : null;
  const checkinQr = checkinUrl ? await QRCode.toString(checkinUrl, { type: "svg", margin: 1, errorCorrectionLevel: "M", color: { dark: "#0f1412", light: "#ffffff" } }) : null;
  const headcount = occ.men + occ.women + occ.children;
  const total = occurrenceTotal({ ...occ, marked: occ.present.length });

  return (
    <div className="animate-rise">
      <Link href={`/w/${org}/attendance`} className="mb-4 inline-flex items-center gap-1 text-[13px] font-medium text-sand-500 hover:text-ink">
        <ChevronLeft className="size-4" /> Attendance
      </Link>
      <PageHeader
        title={occ.serviceName}
        description={`${formatDate(occ.date)}${occ.time ? ` · ${occ.time}` : ""} · ${plural(total, "person", "people")}${headcount ? ` (headcount ${headcount.toLocaleString()})` : ""}`}
      />
      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <Card className="px-5 pt-4 pb-5">
          {canRecord ? (
            <>
              <h2 className="mb-2 text-[15px] font-semibold">Roll-call</h2>
              <RollCall
                slug={org}
                occurrenceId={occ.id}
                roster={roster.map((p) => ({ id: p.id, name: displayName(p), status: p.status, phone: (p.phone ?? "").replace(/\D/g, "") }))}
                initialPresent={occ.present.map((p) => p.personId)}
              />
            </>
          ) : (
            <>
              <h2 className="mb-3 text-[15px] font-semibold">Marked present ({occ.present.length})</h2>
              {occ.present.length === 0 ? (
                <p className="text-sm text-sand-500">No roll-call was taken for this service.</p>
              ) : (
                <ul className="grid gap-2 sm:grid-cols-2">
                  {occ.present.map((p) => {
                    const name = `${p.firstName} ${p.lastName}`.trim();
                    return (
                      <li key={p.personId} className="flex items-center gap-2.5 rounded-md border border-sand-200 px-3 py-2">
                        <Avatar name={name} size="xs" />
                        {ctx.can("people.view") ? (
                          <Link href={`/w/${org}/people/${p.personId}`} className="truncate text-sm hover:underline">
                            {name}
                          </Link>
                        ) : (
                          <span className="truncate text-sm">{name}</span>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </>
          )}
        </Card>
        <div className="flex flex-col gap-6">
          <Card>
            <CardHeader title="Headcount" description="The ushers' count, including people not on roll-call." />
            <div className="px-5 pb-5">
              {canRecord ? (
                <HeadcountForm slug={org} occurrenceId={occ.id} defaults={occ} />
              ) : (
                <dl className="grid grid-cols-2 gap-3 text-sm">
                  {(
                    [
                      ["Men", occ.men],
                      ["Women", occ.women],
                      ["Children", occ.children],
                      ["First-timers", occ.firstTimers],
                    ] as const
                  ).map(([k, v]) => (
                    <div key={k}>
                      <dt className="text-xs text-sand-500">{k}</dt>
                      <dd className="text-lg font-semibold tabular">{v.toLocaleString()}</dd>
                    </div>
                  ))}
                  {occ.notes && <p className="col-span-2 text-[13px] text-sand-600">{occ.notes}</p>}
                </dl>
              )}
            </div>
          </Card>
          {checkin && (
            <Card>
              <CardHeader title="Self check-in" description="People scan a QR code and check themselves in." />
              <div className="px-5 pb-5">
                <CheckinCard slug={org} occurrenceId={occ.id} isOpen={checkin.open} url={checkinUrl} svg={checkinQr} selfCount={checkin.selfCount} isPast={checkin.isPast} />
              </div>
            </Card>
          )}
          {canRecord && (
            <Card>
              <CardHeader title="Mark a whole group" description="E.g. the choir or ushering team who served today." />
              <div className="px-5 pb-5">
                <MarkGroupForm slug={org} occurrenceId={occ.id} groups={groups} />
              </div>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
