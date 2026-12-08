import { Download, HandCoins } from "lucide-react";
import Link from "next/link";
import { AccessDenied } from "@/components/app/access-denied";
import { Pagination } from "@/components/app/filters";
import { DeleteGiftButton, FundButton, OfferingBatchButton, RecordGiftButton } from "@/components/giving/giving-forms";
import { Button } from "@/components/ui/button";
import { SubmitButton } from "@/components/ui/form";
import { Badge, Card, CardHeader, EmptyState, PageHeader } from "@/components/ui/primitives";
import { DONATION_METHODS, label } from "@/lib/constants";
import { formatMoney } from "@/lib/money";
import { formatDate } from "@/lib/utils";
import { requireOrgPage } from "@/server/authz/context";
import { NotFoundError } from "@/server/errors";
import { givingSummary, listDonations, listFunds } from "@/server/services/giving";
import { getPersonProfile } from "@/server/services/people";

export const metadata = { title: "Giving" };

type SP = { fund?: string; method?: string; from?: string; to?: string; person?: string; page?: string };

const selectCls =
  "h-10 rounded-md border border-sand-200 bg-surface px-3 text-sm text-ink shadow-card focus:border-emerald-500 focus:ring-3 focus:ring-emerald-500/15 focus:outline-none";

export default async function GivingPage({ params, searchParams }: { params: Promise<{ org: string }>; searchParams: Promise<SP> }) {
  const { org } = await params;
  const sp = await searchParams;
  const ctx = await requireOrgPage(org);
  if (!ctx.can("giving.view")) return <AccessDenied what="giving records" />;
  const manage = ctx.can("giving.manage");
  const base = `/w/${org}/giving`;
  const page = Math.max(1, Number(sp.page) || 1);
  const filter = { fundId: sp.fund, method: sp.method, from: sp.from, to: sp.to, personId: sp.person };

  const [funds, summary, result, person] = await Promise.all([
    listFunds(ctx),
    givingSummary(ctx),
    listDonations(ctx, { ...filter, page, pageSize: 25 }),
    sp.person && ctx.can("people.view")
      ? getPersonProfile(ctx, sp.person).catch((e) => {
          if (e instanceof NotFoundError) return null;
          throw e;
        })
      : null,
  ]);
  const activeFunds = funds.filter((f) => f.isActive);
  const today = summary.to;
  const qs = (o: Partial<SP>) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ fund: sp.fund, method: sp.method, from: sp.from, to: sp.to, person: sp.person, ...o })) if (v) p.set(k, String(v));
    const s = p.toString();
    return s ? `${base}?${s}` : base;
  };
  const exportQs = new URLSearchParams(Object.entries({ fund: sp.fund, method: sp.method, from: sp.from, to: sp.to, person: sp.person }).filter(([, v]) => v) as [string, string][]).toString();
  const monthTotal = summary.totals.find((t) => t.currency === "NGN") ?? summary.totals[0];
  const maxFund = Math.max(...summary.byFund.map((f) => f.total), 1);
  const filtered = Object.values(filter).some(Boolean);
  const personName = person ? `${person.person.firstName} ${person.person.lastName}`.trim() : null;

  return (
    <div className="animate-rise">
      <PageHeader
        title="Giving"
        description="Tithes, offerings and gifts — recorded carefully and visible only to your finance team."
        actions={
          <>
            {manage && (
              <Button variant="secondary" asChild>
                <a href={`/api/v1/orgs/${org}/giving/export${exportQs ? `?${exportQs}` : ""}`}>
                  <Download /> Export
                </a>
              </Button>
            )}
            {person && (
              <Button variant="secondary" asChild>
                <Link href={`${base}/statement?person=${person.person.id}&year=${today.slice(0, 4)}`}>Giving statement</Link>
              </Button>
            )}
            {manage && activeFunds.length > 0 && <OfferingBatchButton slug={org} funds={activeFunds} today={today} />}
            {manage && activeFunds.length > 0 && (
              <RecordGiftButton
                slug={org}
                funds={activeFunds}
                today={today}
                person={person ? { id: person.person.id, name: personName!, detail: person.person.phone ?? person.person.status } : null}
              />
            )}
          </>
        }
      />

      <div className="mb-6 grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[320px_minmax(0,1fr)]">
        <Card className="p-5">
          <p className="text-[13px] text-sand-500">Received this month</p>
          <p className="mt-2 text-[32px] font-semibold leading-none tracking-tight tabular">{formatMoney(monthTotal?.total ?? 0, monthTotal?.currency ?? "NGN")}</p>
          {summary.totals.length > 1 && (
            <p className="mt-1 text-xs text-sand-500">
              Plus{" "}
              {summary.totals
                .filter((t) => t !== monthTotal)
                .map((t) => formatMoney(t.total, t.currency))
                .join(", ")}
            </p>
          )}
          <p className="mt-3 text-[13px] text-sand-600">
            {summary.givers.toLocaleString()} named giver{summary.givers === 1 ? "" : "s"} · since {formatDate(summary.from)}
          </p>
        </Card>
        <Card>
          <CardHeader title="By fund this month" />
          {summary.byFund.length === 0 ? (
            <p className="px-5 pb-5 text-sm text-sand-500">Nothing recorded this month yet.</p>
          ) : (
            <ul className="flex flex-col gap-3 px-5 pb-5">
              {summary.byFund.map((f) => (
                <li key={`${f.fundId}-${f.currency}`}>
                  <Link href={qs({ fund: f.fundId, from: summary.from, to: summary.to, page: undefined })} className="group block">
                    <div className="mb-1 flex items-baseline justify-between gap-3 text-sm">
                      <span className="font-medium group-hover:underline">{f.fundName}</span>
                      <span className="tabular">
                        {formatMoney(f.total, f.currency)} <span className="text-xs text-sand-500">· {f.gifts}</span>
                      </span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-sand-100">
                      <div className="h-full rounded-full bg-emerald-500/80" style={{ width: `${Math.max((f.total / maxFund) * 100, 2)}%` }} />
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 xl:grid-cols-[minmax(0,1fr)_280px]">
        <div className="min-w-0">
          <form className="mb-4 flex flex-wrap items-end gap-2" aria-label="Filter gifts">
            {sp.person && <input type="hidden" name="person" value={sp.person} />}
            <label className="flex flex-col gap-1 text-xs text-sand-500">
              Fund
              <select name="fund" defaultValue={sp.fund ?? ""} className={selectCls}>
                <option value="">All funds</option>
                {funds.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-xs text-sand-500">
              Method
              <select name="method" defaultValue={sp.method ?? ""} className={selectCls}>
                <option value="">Any method</option>
                {DONATION_METHODS.map((m) => (
                  <option key={m} value={m}>
                    {label(m)}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-xs text-sand-500">
              From
              <input type="date" name="from" defaultValue={sp.from ?? ""} className={selectCls} />
            </label>
            <label className="flex flex-col gap-1 text-xs text-sand-500">
              To
              <input type="date" name="to" defaultValue={sp.to ?? ""} className={selectCls} />
            </label>
            <SubmitButton variant="secondary">
              Apply
            </SubmitButton>
            {filtered && (
              <Link href={base} className="inline-flex h-10 items-center px-2 text-sm font-medium text-emerald-700 hover:underline">
                Clear
              </Link>
            )}
          </form>
          {personName && (
            <p className="mb-3 text-sm text-sand-600">
              Showing gifts from{" "}
              <Link href={`/w/${org}/people/${sp.person}`} className="font-medium text-ink hover:underline">
                {personName}
              </Link>
            </p>
          )}
          {filtered && result.totals.length > 0 && (
            <p className="mb-3 text-sm text-sand-600">
              {result.total.toLocaleString()} gift{result.total === 1 ? "" : "s"} totalling{" "}
              <span className="font-semibold text-ink">{result.totals.map((t) => formatMoney(t.total, t.currency)).join(" + ")}</span>
            </p>
          )}

          {result.rows.length === 0 ? (
            <Card>
              <EmptyState
                icon={<HandCoins />}
                title={filtered ? "No gifts match those filters" : "No gifts recorded yet"}
                description={filtered ? "Try a different fund, method or date range." : "Record Sunday offerings and personal gifts to see totals by fund."}
              />
            </Card>
          ) : (
            <>
              <Card className="hidden overflow-hidden md:block">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-sand-200 bg-sand-50/60 text-left text-xs font-medium text-sand-500">
                      <th className="px-5 py-3 font-medium">Date</th>
                      <th className="px-3 py-3 font-medium">Giver</th>
                      <th className="px-3 py-3 font-medium">Fund</th>
                      <th className="px-3 py-3 font-medium">Method</th>
                      <th className="px-3 py-3 text-right font-medium">Amount</th>
                      {manage && <th className="w-12 px-3 py-3" aria-label="Actions" />}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-sand-100">
                    {result.rows.map((d) => {
                      const giver = d.personId ? `${d.firstName} ${d.lastName}`.trim() : null;
                      return (
                        <tr key={d.id} className="hover:bg-sand-50">
                          <td className="px-5 py-3 whitespace-nowrap text-sand-600">{formatDate(d.receivedAt)}</td>
                          <td className="px-3 py-3">
                            {giver ? (
                              ctx.can("people.view") ? (
                                <Link href={`/w/${org}/people/${d.personId}`} className="font-medium hover:underline">
                                  {giver}
                                </Link>
                              ) : (
                                <span className="font-medium">{giver}</span>
                              )
                            ) : (
                              <span className="text-sand-500">{d.note ?? "Anonymous"}</span>
                            )}
                          </td>
                          <td className="px-3 py-3">
                            <Badge>{d.fundName}</Badge>
                          </td>
                          <td className="px-3 py-3 text-sand-600">
                            {label(d.method)}
                            {d.reference && <span className="block text-xs text-sand-400">{d.reference}</span>}
                          </td>
                          <td className="px-3 py-3 text-right font-semibold tabular">{formatMoney(d.amountMinor, d.currency)}</td>
                          {manage && (
                            <td className="px-3 py-3 text-right">
                              <DeleteGiftButton slug={org} id={d.id} description={`${formatMoney(d.amountMinor, d.currency)} gift`} />
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </Card>
              <ul className="flex flex-col gap-2 md:hidden">
                {result.rows.map((d) => {
                  const giver = d.personId ? `${d.firstName} ${d.lastName}`.trim() : null;
                  return (
                    <li key={d.id} className="flex items-center gap-3 rounded-lg border border-sand-200 bg-surface p-3.5 shadow-card">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[15px] font-medium">{giver ?? d.note ?? "Anonymous"}</span>
                        <span className="block truncate text-[13px] text-sand-500">
                          {d.fundName} · {label(d.method)} · {formatDate(d.receivedAt, { short: true })}
                        </span>
                      </span>
                      <span className="font-semibold tabular">{formatMoney(d.amountMinor, d.currency)}</span>
                    </li>
                  );
                })}
              </ul>
              <Pagination page={result.page} pageSize={result.pageSize} total={result.total} href={(p) => qs({ page: String(p) })} />
            </>
          )}
        </div>
        <Card className="self-start">
          <CardHeader title="Funds" action={manage ? <FundButton slug={org} /> : null} />
          <ul className="flex flex-col gap-1 px-3 pb-3">
            {funds.map((f) => (
              <li key={f.id} className="flex items-center gap-2 rounded-md px-2 py-1.5">
                <Link href={qs({ fund: f.id, page: undefined })} className="min-w-0 flex-1 truncate text-sm hover:underline">
                  {f.name}
                </Link>
                {!f.isActive && <Badge>Inactive</Badge>}
                {manage && <FundButton slug={org} fund={f} />}
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  );
}
