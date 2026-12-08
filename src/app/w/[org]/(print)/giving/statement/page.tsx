import type { Metadata } from "next";
import Link from "next/link";
import { AccessDenied } from "@/components/app/access-denied";
import { PrintButton } from "@/components/giving/print-button";
import { label } from "@/lib/constants";
import { formatMoney } from "@/lib/money";
import { formatDate } from "@/lib/utils";
import { requireOrgPage } from "@/server/authz/context";
import { givingStatement } from "@/server/services/online-giving";

export const metadata: Metadata = { title: "Giving statement" };

/** A printable record of one person's giving in a calendar year (for their own records or tax). */
export default async function StatementPage({ params, searchParams }: { params: Promise<{ org: string }>; searchParams: Promise<{ person?: string; year?: string }> }) {
  const { org } = await params;
  const sp = await searchParams;
  const ctx = await requireOrgPage(org);
  if (!ctx.can("giving.view")) return <AccessDenied what="giving records" />;
  const year = Number(sp.year) || new Date().getFullYear();
  const s = await givingStatement(ctx, String(sp.person ?? ""), year);
  const name = `${s.person.firstName} ${s.person.lastName ?? ""}`.trim();
  const yearLink = (y: number) => `/w/${org}/giving/statement?person=${s.person.id}&year=${y}`;
  const total = s.totals.map((t) => formatMoney(t.total, t.currency)).join(" + ") || formatMoney(0);
  return (
    <div className="min-h-screen bg-sand-50 py-8 print:bg-white print:py-0">
      <div className="mx-auto mb-6 flex max-w-3xl flex-wrap items-center justify-between gap-3 px-4 print:hidden">
        <Link href={`/w/${org}/people/${s.person.id}`} className="text-sm font-medium text-emerald-700 hover:underline">
          ← Back to {name}
        </Link>
        <div className="flex items-center gap-3 text-sm">
          <Link href={yearLink(year - 1)} className="text-sand-600 hover:underline">
            {year - 1}
          </Link>
          <span className="font-semibold">{year}</span>
          <Link href={yearLink(year + 1)} className="text-sand-600 hover:underline">
            {year + 1}
          </Link>
          <PrintButton />
        </div>
      </div>
      <article className="mx-auto max-w-3xl bg-white px-10 py-12 text-[14px] text-ink shadow-card print:max-w-none print:px-0 print:py-0 print:shadow-none">
        <header className="flex flex-wrap items-start justify-between gap-6 border-b border-sand-200 pb-6">
          <div>
            <p className="text-[13px] uppercase tracking-wide text-sand-500">Giving statement</p>
            <h1 className="mt-1 font-serif text-[30px] leading-tight">{s.church.name}</h1>
            {s.church.city && <p className="text-sand-600">{s.church.city}</p>}
          </div>
          <div className="text-right">
            <p className="text-[13px] text-sand-500">1 January to 31 December {year}</p>
            <p className="mt-2 font-semibold">{name}</p>
            {s.person.address && <p className="text-sand-600">{s.person.address}</p>}
            {s.person.email && <p className="text-sand-600">{s.person.email}</p>}
          </div>
        </header>

        <section className="mt-6 flex flex-wrap items-baseline justify-between gap-4">
          <p className="text-sand-600">
            Total given in {year} ({s.rows.length} gift{s.rows.length === 1 ? "" : "s"})
          </p>
          <p className="text-[26px] font-semibold tabular" data-testid="statement-total">
            {total}
          </p>
        </section>

        {s.byFund.length > 1 && (
          <table className="mt-4 w-full">
            <tbody>
              {s.byFund.map((f) => (
                <tr key={f.fund} className="border-b border-sand-100">
                  <td className="py-1.5 text-sand-600">{f.fund}</td>
                  <td className="py-1.5 text-right tabular">{f.totals.map((t) => formatMoney(t.total, t.currency)).join(" + ")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {s.rows.length === 0 ? (
          <p className="mt-8 text-sand-500">No gifts recorded for {name} in {year}.</p>
        ) : (
          <table className="mt-8 w-full">
            <thead>
              <tr className="border-b border-sand-200 text-left text-[12px] uppercase tracking-wide text-sand-500">
                <th className="py-2 font-medium">Date</th>
                <th className="py-2 font-medium">Fund</th>
                <th className="py-2 font-medium">Method</th>
                <th className="py-2 text-right font-medium">Amount</th>
              </tr>
            </thead>
            <tbody>
              {s.rows.map((r) => (
                <tr key={r.id} className="border-b border-sand-100 break-inside-avoid">
                  <td className="py-2">{formatDate(r.receivedAt)}</td>
                  <td className="py-2">{r.fundName}</td>
                  <td className="py-2 text-sand-600">{label(r.method)}</td>
                  <td className="py-2 text-right tabular">{formatMoney(r.amountMinor, r.currency)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        <footer className="mt-10 border-t border-sand-200 pt-4 text-[12px] text-sand-500">
          Thank you for your faithful giving. This statement lists the gifts {s.church.name} recorded for you in {year}. Please contact the church office if anything
          looks wrong.
        </footer>
      </article>
    </div>
  );
}
