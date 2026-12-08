import type { Metadata } from "next";
import Link from "next/link";
import { PrintButton } from "@/components/giving/print-button";
import { PageTitle, Tile } from "@/components/member/bits";
import { label } from "@/lib/constants";
import { formatMoney } from "@/lib/money";
import { formatDate } from "@/lib/utils";
import { memberGiving } from "@/server/member/data";
import { requireMember } from "@/server/member/page";
import { publicGiving } from "@/server/services/online-giving";

export const metadata: Metadata = { title: "My giving" };

export default async function MemberGivingPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ year?: string }> }) {
  const { slug } = await params;
  const sp = await searchParams;
  const m = await requireMember(slug);
  const [g, online] = await Promise.all([memberGiving(m, Number(sp.year) || undefined), publicGiving(m.orgId)]);
  const years = Array.from({ length: g.thisYear - g.firstYear + 1 }, (_, i) => g.thisYear - i);
  const total = g.totals.map((t) => formatMoney(t.total, t.currency)).join(" + ") || formatMoney(0);
  return (
    <>
      <PageTitle sub="Every gift recorded for you. Only you and the church's finance team can see this.">My giving</PageTitle>
      <div className="mb-4 flex flex-wrap items-center gap-2 print:hidden">
        {years.map((y) => (
          <Link
            key={y}
            href={`/m/${slug}/giving?year=${y}`}
            aria-current={y === g.year ? "page" : undefined}
            className={y === g.year ? "rounded-full bg-ink px-3 py-1 text-[14px] text-ivory" : "rounded-full border border-sand-200 px-3 py-1 text-[14px] text-sand-700 hover:border-sand-300"}
          >
            {y}
          </Link>
        ))}
        <span className="ml-auto">
          <PrintButton />
        </span>
      </div>
      <Tile>
        <p className="text-[14px] text-sand-600">
          {m.church.name} · {g.year} · {g.rows.length} gift{g.rows.length === 1 ? "" : "s"}
        </p>
        <p className="mt-1 text-[30px] font-semibold tabular" data-testid="giving-total">
          {total}
        </p>
        {g.rows.length > 0 && (
          <table className="mt-4 w-full text-[14px]">
            <tbody>
              {g.rows.map((r) => (
                <tr key={r.id} className="border-t border-sand-100">
                  <td className="py-2">{formatDate(r.receivedAt, { short: true })}</td>
                  <td className="py-2">
                    {r.fundName} <span className="text-sand-500">· {label(r.method)}</span>
                  </td>
                  <td className="py-2 text-right tabular">{formatMoney(r.amountMinor, r.currency)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Tile>
      {online && (
        <p className="mt-6 print:hidden">
          <Link href={`/c/${slug}/give`} className="inline-flex h-12 items-center rounded-lg bg-emerald-600 px-5 text-[15px] font-medium text-white hover:bg-emerald-700">
            Give online
          </Link>
        </p>
      )}
    </>
  );
}
