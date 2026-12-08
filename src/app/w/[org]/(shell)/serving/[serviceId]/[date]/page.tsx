import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AccessDenied } from "@/components/app/access-denied";
import { PrintButton } from "@/components/giving/print-button";
import { AssignForm, CopyPlanButton, PlanItemButton, PlanItemControls, Unassign } from "@/components/serving/serving";
import { Badge, Card, CardHeader, PageHeader, type Tone } from "@/components/ui/primitives";
import { requireOrgPage } from "@/server/authz/context";
import { NotFoundError } from "@/server/errors";
import { longDate, PLAN_KIND_LABELS, rotaFor } from "@/server/services/serving";

export const metadata: Metadata = { title: "Rota" };

const STATUS: Record<string, { label: string; tone: Tone }> = {
  pending: { label: "Waiting", tone: "info" },
  accepted: { label: "Confirmed", tone: "emerald" },
  declined: { label: "Can't make it", tone: "warning" },
};

export default async function RotaPage({ params }: { params: Promise<{ org: string; serviceId: string; date: string }> }) {
  const { org, serviceId, date } = await params;
  const ctx = await requireOrgPage(org);
  if (!ctx.canAny("serving.view", "serving.manage")) return <AccessDenied what="rotas" />;
  const r = await rotaFor(ctx, serviceId, date).catch((e) => {
    if (e instanceof NotFoundError) notFound();
    throw e;
  });
  const kinds = Object.entries(PLAN_KIND_LABELS);
  const total = r.items.reduce((n, i) => n + (i.minutes ?? 0), 0);
  return (
    <div className="animate-rise">
      <PageHeader
        eyebrow={
          <Link href={`/w/${org}/serving`} className="hover:underline print:hidden">
            ← Serving
          </Link>
        }
        title={`${r.service.name}, ${longDate(date)}`}
        description={r.service.time ? `Starts at ${r.service.time}.` : undefined}
        actions={
          <span className="print:hidden">
            <PrintButton />
          </span>
        }
      />
      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <section aria-label="Rota" className="flex flex-col gap-4">
          <h2 className="text-[17px] font-semibold">Rota</h2>
          {r.teams.every((t) => !t.positions.length) && <p className="text-sm text-sand-500">No positions set up yet. Add them under Serving → Teams.</p>}
          {r.teams
            .filter((t) => t.positions.length)
            .map((t) => (
              <Card key={t.id} aria-label={t.name}>
                <CardHeader title={t.name} />
                <ul className="divide-y divide-sand-100 px-5 pb-3">
                  {t.positions.map((p) => {
                    const live = p.assigned.filter((a) => a.status !== "declined").length;
                    return (
                      <li key={p.id} className="flex flex-col gap-2 py-3" aria-label={p.name}>
                        <div className="flex items-baseline justify-between gap-3">
                          <span className="text-sm font-medium">{p.name}</span>
                          <span className={live >= p.needed ? "text-xs text-emerald-700" : "text-xs text-sand-500"}>
                            {live} of {p.needed}
                          </span>
                        </div>
                        {p.assigned.length > 0 && (
                          <ul className="flex flex-col gap-1">
                            {p.assigned.map((a) => (
                              <li key={a.id} className="flex items-center gap-2 text-sm">
                                <Link href={`/w/${org}/people/${a.personId}`} className="hover:underline">
                                  {a.name}
                                </Link>
                                <Badge tone={STATUS[a.status]?.tone ?? "neutral"}>{STATUS[a.status]?.label ?? a.status}</Badge>
                                {a.reply && <span className="truncate text-[13px] text-sand-500">“{a.reply}”</span>}
                                {t.canSchedule && (
                                  <span className="ml-auto print:hidden">
                                    <Unassign slug={org} id={a.id} name={a.name} />
                                  </span>
                                )}
                              </li>
                            ))}
                          </ul>
                        )}
                        {t.canSchedule && live < p.needed && (
                          <div className="print:hidden">
                            <AssignForm slug={org} serviceId={r.service.id} date={date} positionId={p.id} positionName={p.name} candidates={t.members} />
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </Card>
            ))}
        </section>

        <section aria-label="Order of service" className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-[17px] font-semibold">Order of service</h2>
            {r.canManage && (
              <div className="flex items-center gap-1 print:hidden">
                {!r.items.length && <CopyPlanButton slug={org} serviceId={r.service.id} date={date} />}
                <PlanItemButton slug={org} serviceId={r.service.id} date={date} kinds={kinds} />
              </div>
            )}
          </div>
          <Card>
            {r.items.length ? (
              <>
                <ol className="divide-y divide-sand-100">
                  {r.items.map((it, i) => (
                    <li key={it.id} className="flex items-start gap-3 px-5 py-3">
                      <span className="w-5 pt-0.5 text-right text-[13px] tabular text-sand-400">{i + 1}</span>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm">
                          <span className="font-medium">{it.title}</span>{" "}
                          <span className="text-[12px] text-sand-500">{PLAN_KIND_LABELS[it.kind as keyof typeof PLAN_KIND_LABELS] ?? it.kind}</span>
                        </p>
                        {(it.leader || it.notes) && (
                          <p className="text-[13px] text-sand-600">
                            {it.leader}
                            {it.leader && it.notes ? " · " : ""}
                            {it.notes}
                          </p>
                        )}
                      </div>
                      {it.minutes !== null && <span className="pt-0.5 text-[13px] tabular text-sand-500">{it.minutes} min</span>}
                      {r.canManage && (
                        <div className="flex items-center print:hidden">
                          <PlanItemButton slug={org} serviceId={r.service.id} date={date} kinds={kinds} item={it} />
                          <PlanItemControls slug={org} id={it.id} title={it.title} first={i === 0} last={i === r.items.length - 1} />
                        </div>
                      )}
                    </li>
                  ))}
                </ol>
                {total > 0 && <p className="border-t border-sand-100 px-5 py-3 text-right text-[13px] text-sand-600">About {total} minutes in all</p>}
              </>
            ) : (
              <p className="px-5 py-6 text-sm text-sand-500">Nothing planned yet.{r.canManage ? " Add songs, readings, the sermon and the rest, in order." : ""}</p>
            )}
          </Card>
        </section>
      </div>
    </div>
  );
}
