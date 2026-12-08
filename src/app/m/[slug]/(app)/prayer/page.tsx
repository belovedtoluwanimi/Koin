import type { Metadata } from "next";
import { PageTitle, Section, Tile } from "@/components/member/bits";
import { PrayerForm } from "@/components/member/forms";
import { formatDate } from "@/lib/utils";
import { memberPrayers } from "@/server/member/data";
import { requireMember } from "@/server/member/page";

export const metadata: Metadata = { title: "Prayer" };

const STATUS: Record<string, string> = { new: "Received", assigned: "Being prayed for", praying: "Being prayed for", follow_up: "Someone will be in touch", answered: "Answered", closed: "Closed" };

export default async function MemberPrayerPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const m = await requireMember(slug);
  const list = await memberPrayers(m);
  return (
    <>
      <PageTitle sub={`${m.church.name} would be honoured to pray with you.`}>Prayer</PageTitle>
      <PrayerForm slug={slug} />
      <Section title="My prayer requests">
        {list.length ? (
          <ul className="flex flex-col gap-3">
            {list.map((p) => (
              <li key={p.id}>
                <Tile>
                  <p className="text-[12px] text-sand-500">
                    {formatDate(p.createdAt)} · {STATUS[p.status] ?? p.status} · {p.visibility === "private" ? "Pastors only" : "Prayer team"}
                  </p>
                  <p className="mt-1 whitespace-pre-line text-[15px]">{p.body}</p>
                  {p.prayedCount > 0 && <p className="mt-1 text-[13px] text-emerald-700">Prayed for {p.prayedCount} time{p.prayedCount === 1 ? "" : "s"}</p>}
                </Tile>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-[15px] text-sand-500">You haven&apos;t shared a prayer request yet.</p>
        )}
      </Section>
    </>
  );
}
