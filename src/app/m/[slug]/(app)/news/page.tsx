import type { Metadata } from "next";
import Link from "next/link";
import { PageTitle } from "@/components/member/bits";
import { formatDate } from "@/lib/utils";
import { memberAnnouncements } from "@/server/member/data";
import { requireMember } from "@/server/member/page";

export const metadata: Metadata = { title: "News" };

export default async function MemberNews({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const m = await requireMember(slug);
  const list = await memberAnnouncements(m, 50);
  return (
    <>
      <PageTitle>News</PageTitle>
      {list.length ? (
        <ul className="flex flex-col gap-3">
          {list.map((a) => (
            <li key={a.id}>
              <Link href={`/m/${slug}/news/${a.id}`} className="block rounded-xl border border-sand-200 bg-surface p-4 shadow-card hover:border-sand-300">
                <p className="text-[12px] text-sand-500">
                  {a.pinned && "Pinned · "}
                  {formatDate(a.createdAt)}
                </p>
                <p className="mt-0.5 font-semibold">{a.title}</p>
                <p className="mt-1 line-clamp-2 text-[14px] text-sand-600">{a.body.replace(/[*_]/g, "")}</p>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-[15px] text-sand-500">No news yet.</p>
      )}
    </>
  );
}
