import { CalendarCheck2, MessageCircle, UsersRound } from "lucide-react";
import Link from "next/link";
import { AccessDenied } from "@/components/app/access-denied";
import { FilterTabs } from "@/components/app/filters";
import { StatusBadge } from "@/components/app/status";
import { TrendBars } from "@/components/app/trend-bars";
import { OpenServiceButton, OtherDateButton, ServiceButton } from "@/components/attendance/attendance-forms";
import { Avatar, Badge, Card, CardHeader, EmptyState, PageHeader } from "@/components/ui/primitives";
import { WEEKDAYS } from "@/lib/constants";
import { addDays, lastWeekday } from "@/lib/dates";
import { toWhatsAppNumber, whatsAppLink } from "@/lib/phone";
import { formatDate, plural } from "@/lib/utils";
import { requireOrgPage } from "@/server/authz/context";
import { listAbsentPeople } from "@/server/services/absence";
import { attendanceTrend, listOccurrences, listServices, occurrenceTotal } from "@/server/services/attendance";

export const metadata = { title: "Attendance" };

const short = (d: string) => formatDate(d, { short: true });

export default async function AttendancePage({ params, searchParams }: { params: Promise<{ org: string }>; searchParams: Promise<{ view?: string }> }) {
  const { org } = await params;
  const { view } = await searchParams;
  const ctx = await requireOrgPage(org);
  if (!ctx.canAny("attendance.view", "attendance.record")) return <AccessDenied what="attendance" />;
  const base = `/w/${org}/attendance`;
  const canRecord = ctx.can("attendance.record");
  const absentView = view === "absent" && ctx.can("people.view");

  const [services, trend, occurrences, absent] = await Promise.all([
    listServices(ctx),
    attendanceTrend(ctx, 13),
    absentView ? [] : listOccurrences(ctx, 40),
    absentView ? listAbsentPeople(ctx) : null,
  ]);
  const active = services.filter((s) => s.isActive);
  const held = trend.weeks.filter((w) => w.total > 0);
  const average = held.length ? Math.round(held.reduce((s, w) => s + w.total, 0) / held.length) : 0;
  const last = held.at(-1);

  return (
    <div className="animate-rise">
      <PageHeader
        title="Attendance"
        description="Sunday services, headcounts and roll-call — so no one slips away unnoticed."
        actions={canRecord && active.length > 0 ? <OtherDateButton slug={org} services={active} defaultDate={trend.today} /> : null}
      />

      <div className="mb-5">
        <FilterTabs
          label="Attendance views"
          active={absentView ? "absent" : "overview"}
          items={[
            { key: "overview", label: "Overview", href: base },
            ...(ctx.can("people.view") ? [{ key: "absent", label: "Not seen lately", href: `${base}?view=absent` }] : []),
          ]}
        />
      </div>

      {absentView && absent ? (
        <Card>
          <div className="border-b border-sand-100 px-5 py-4 text-sm text-sand-600">
            People who usually come but haven&apos;t been marked present at a service, group or event in the last {plural(absent.weeks, "week")}. A friendly call often means a lot.
          </div>
          {absent.people.length === 0 ? (
            <EmptyState icon={<UsersRound />} title="No one has slipped away" description={absent.enoughRecords ? "Everyone who usually comes has been marked present recently. Keep taking roll-call to keep this accurate." : "Take roll-call for a few weeks, and anyone who stops coming will show here."} />
          ) : (
            <ul className="divide-y divide-sand-100">
              {absent.people.map((p) => {
                const name = `${p.firstName} ${p.lastName}`.trim();
                const wa = toWhatsAppNumber(p.phone, ctx.org.country, ctx.org.timezone);
                return (
                  <li key={p.id} className="flex items-center gap-3 px-5 py-3.5">
                    <Avatar name={name} size="sm" />
                    <Link href={`/w/${org}/people/${p.id}`} className="min-w-0 flex-1 hover:underline">
                      <span className="block truncate text-sm font-medium">{name}</span>
                      <span className="block text-xs text-sand-500">{p.lastSeen ? `Last seen ${formatDate(p.lastSeen)}` : "No recent attendance"}</span>
                    </Link>
                    <StatusBadge value={p.status} className="max-sm:hidden" />
                    {wa && (
                      <a
                        href={whatsAppLink(wa, `Hi ${p.firstName}, we've missed you at church lately. Hope all is well — is there anything we can pray with you about?`)}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`WhatsApp ${name}`}
                        className="grid size-10 place-items-center rounded-md text-emerald-700 hover:bg-emerald-50"
                      >
                        <MessageCircle className="size-5" />
                      </a>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      ) : (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
          <div className="flex min-w-0 flex-col gap-6">
            {canRecord && (
              <section aria-labelledby="take">
                <h2 id="take" className="mb-3 text-[13px] font-semibold uppercase tracking-[0.08em] text-sand-500">
                  Take attendance
                </h2>
                {active.length === 0 ? (
                  <Card>
                    <EmptyState icon={<CalendarCheck2 />} title="Add your services first" description="Tell KOIN when you gather — e.g. First Service, Sundays at 08:00." action={<ServiceButton slug={org} />} />
                  </Card>
                ) : (
                  <div className="grid gap-3 sm:grid-cols-2">
                    {active.map((s) => {
                      const date = lastWeekday(trend.today, s.weekday);
                      return (
                        <OpenServiceButton
                          key={s.id}
                          slug={org}
                          serviceId={s.id}
                          date={date}
                          label={s.name}
                          sub={`${date === trend.today ? "Today" : formatDate(date)}${s.time ? ` · ${s.time}` : ""}`}
                        />
                      );
                    })}
                  </div>
                )}
              </section>
            )}

            <Card>
              <CardHeader
                title="Sunday attendance"
                description={held.length ? `Last 13 weeks · average ${average.toLocaleString()}` : "Last 13 weeks"}
                action={last ? <Badge tone="emerald">{`${short(last.date)}: ${last.total.toLocaleString()}`}</Badge> : null}
              />
              <div className="px-5 pb-5">
                <TrendBars
                  label="Attendance per week"
                  data={trend.weeks.map((w) => ({
                    key: w.date,
                    label: short(w.date).replace(/ \d{4}$/, ""),
                    value: w.total,
                    title: `${formatDate(w.date)}: ${w.total.toLocaleString()} (${w.firstTimers} first-timers, ${w.marked} on roll-call)`,
                  }))}
                />
              </div>
            </Card>

            <Card className="overflow-hidden">
              <CardHeader title="Recent services" />
              {occurrences.length === 0 ? (
                <EmptyState icon={<CalendarCheck2 />} title="No services recorded yet" description={canRecord ? "Open this Sunday's roll-call above to get started." : "When your team takes attendance, services will appear here."} />
              ) : (
                <>
                  <table className="hidden w-full text-sm md:table">
                    <thead>
                      <tr className="border-y border-sand-200 bg-sand-50/60 text-left text-xs font-medium text-sand-500">
                        <th className="px-5 py-2.5 font-medium">Date</th>
                        <th className="px-3 py-2.5 font-medium">Service</th>
                        <th className="px-3 py-2.5 text-right font-medium">Men / Women / Children</th>
                        <th className="px-3 py-2.5 text-right font-medium">First-timers</th>
                        <th className="px-3 py-2.5 text-right font-medium">Roll-call</th>
                        <th className="px-5 py-2.5 text-right font-medium">Total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-sand-100">
                      {occurrences.map((o) => (
                        <tr key={o.id} className="relative hover:bg-sand-50">
                          <td className="px-5 py-3">
                            <Link href={`${base}/${o.id}`} className="font-medium text-ink after:absolute after:inset-0">
                              {formatDate(o.date)}
                            </Link>
                          </td>
                          <td className="px-3 py-3 text-sand-700">{o.serviceName}</td>
                          <td className="px-3 py-3 text-right text-sand-600 tabular">{o.men + o.women + o.children ? `${o.men} / ${o.women} / ${o.children}` : "—"}</td>
                          <td className="px-3 py-3 text-right text-sand-600 tabular">{o.firstTimers || "—"}</td>
                          <td className="px-3 py-3 text-right text-sand-600 tabular">{o.marked || "—"}</td>
                          <td className="px-5 py-3 text-right font-semibold tabular">{occurrenceTotal(o).toLocaleString()}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <ul className="divide-y divide-sand-100 border-t border-sand-100 md:hidden">
                    {occurrences.map((o) => (
                      <li key={o.id}>
                        <Link href={`${base}/${o.id}`} className="flex items-center gap-3 px-5 py-3.5 active:bg-sand-50">
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-[15px] font-medium">{o.serviceName}</span>
                            <span className="block text-[13px] text-sand-500">
                              {formatDate(o.date)}
                              {o.firstTimers ? ` · ${plural(o.firstTimers, "first-timer")}` : ""}
                            </span>
                          </span>
                          <span className="text-right">
                            <span className="block text-lg font-semibold tabular">{occurrenceTotal(o).toLocaleString()}</span>
                            <span className="block text-[11px] text-sand-500">{o.marked ? `${o.marked} on roll-call` : "headcount"}</span>
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </Card>
          </div>

          <div className="flex flex-col gap-6">
            <Card>
              <CardHeader title="Services" description="When your church gathers." action={canRecord ? <ServiceButton slug={org} /> : null} />
              {services.length === 0 ? (
                <p className="px-5 pb-5 text-sm text-sand-500">No services yet.</p>
              ) : (
                <ul className="flex flex-col gap-1 px-3 pb-3">
                  {services.map((s) => (
                    <li key={s.id} className="flex items-center gap-3 rounded-md px-2 py-2">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">{s.name}</span>
                        <span className="block text-xs text-sand-500">
                          {WEEKDAYS[s.weekday]}s{s.time ? ` · ${s.time}` : ""}
                        </span>
                      </span>
                      {!s.isActive && <Badge>Inactive</Badge>}
                      {canRecord && <ServiceButton slug={org} service={s} />}
                    </li>
                  ))}
                </ul>
              )}
            </Card>
            <Card className="p-5">
              <p className="text-[13px] text-sand-500">This quarter</p>
              <div className="mt-3 grid grid-cols-2 gap-4">
                <div>
                  <p className="text-[26px] font-semibold leading-none tabular">{held.reduce((s, w) => s + w.firstTimers, 0).toLocaleString()}</p>
                  <p className="mt-1.5 text-[13px] text-sand-600">First-timers</p>
                </div>
                <div>
                  <p className="text-[26px] font-semibold leading-none tabular">{average.toLocaleString()}</p>
                  <p className="mt-1.5 text-[13px] text-sand-600">Average Sunday</p>
                </div>
              </div>
              <p className="mt-4 text-xs text-sand-500">Week of {formatDate(addDays(trend.thisSunday, -84))} – {formatDate(trend.thisSunday)}</p>
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}
