import { CalendarDays, Flame, HandCoins, UsersRound } from "lucide-react";
import Link from "next/link";
import { Section, Tile } from "@/components/member/bits";
import { formatDate, formatDateTime } from "@/lib/utils";
import { memberHome } from "@/server/member/data";
import { requireMember } from "@/server/member/page";

export default async function MemberHome({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const m = await requireMember(slug);
  const h = await memberHome(m);
  const base = `/m/${slug}`;
  return (
    <>
      <h1 className="font-serif text-[40px] leading-[1.05]">
        Hello, <em className="text-emerald-700">{m.name}.</em>
      </h1>

      <div className="mt-6 grid grid-cols-2 gap-3">
        {[
          { href: `${base}/events`, icon: CalendarDays, label: "Events" },
          { href: `${base}/prayer`, icon: Flame, label: h.openPrayers ? `Prayer (${h.openPrayers})` : "Prayer" },
          { href: `${base}/giving`, icon: HandCoins, label: "My giving" },
          { href: `${base}/me`, icon: UsersRound, label: "Me & household" },
        ].map((l) => (
          <Link key={l.href} href={l.href} className="flex items-center gap-3 rounded-xl border border-sand-200 bg-surface p-4 text-[15px] font-medium shadow-card hover:border-sand-300">
            <l.icon className="size-5 text-emerald-600" /> {l.label}
          </Link>
        ))}
      </div>

      <Section title="Latest news" more={{ href: `${base}/news`, label: "All news" }}>
        {h.news.length ? (
          <ul className="flex flex-col gap-3">
            {h.news.map((a) => (
              <li key={a.id}>
                <Link href={`${base}/news/${a.id}`} className="block rounded-xl border border-sand-200 bg-surface p-4 shadow-card hover:border-sand-300">
                  <p className="text-[12px] text-sand-500">{formatDate(a.createdAt)}</p>
                  <p className="mt-0.5 font-semibold">{a.title}</p>
                  <p className="mt-1 line-clamp-2 text-[14px] text-sand-600">{a.body.replace(/[*_]/g, "")}</p>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-[15px] text-sand-500">No news yet.</p>
        )}
      </Section>

      <Section title="Coming up" more={{ href: `${base}/events`, label: "All events" }}>
        {h.upcoming.length ? (
          <ul className="flex flex-col gap-3">
            {h.upcoming.map((e) => (
              <li key={e.id}>
                <Tile>
                  <p className="font-semibold">{e.title}</p>
                  <p className="text-[14px] text-sand-600">
                    {formatDateTime(e.startsAt, m.church.timezone)}
                    {e.location ? ` · ${e.location}` : ""}
                  </p>
                  {e.registered && <p className="mt-1 text-[13px] font-medium text-emerald-700">You&apos;re registered</p>}
                </Tile>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-[15px] text-sand-500">Nothing on the calendar just now.</p>
        )}
      </Section>

      <Section title="My groups">
        {h.groups.length ? (
          <ul className="flex flex-col gap-3">
            {h.groups.map((g) => (
              <li key={g.id}>
                <Tile>
                  <p className="font-semibold">{g.name}</p>
                  <p className="text-[14px] text-sand-600">
                    {[g.meetingDay && `${g.meetingDay}${g.meetingTime ? ` at ${g.meetingTime}` : ""}`, g.location, g.leaderName && `Led by ${g.leaderName}`].filter(Boolean).join(" · ") || "Ask your leader when you meet."}
                  </p>
                </Tile>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-[15px] text-sand-500">You&apos;re not in a group yet. Ask someone at church about joining a house fellowship or class.</p>
        )}
      </Section>
    </>
  );
}
