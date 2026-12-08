import type { Metadata } from "next";
import { PageTitle, Tile } from "@/components/member/bits";
import { EventRegister } from "@/components/member/forms";
import { dateLocale } from "@/i18n/config";
import { getT } from "@/i18n/server";
import { formatDateTime } from "@/lib/utils";
import { memberEvents } from "@/server/member/data";
import { memberChurch } from "@/server/member/auth";
import { requireMember } from "@/server/member/page";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const c = await memberChurch((await params).slug);
  return { title: (await getT(c?.language))("member.nav.events") };
}

export default async function MemberEventsPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const m = await requireMember(slug);
  const [list, t] = await Promise.all([memberEvents(m), getT(m.church.language)]);
  return (
    <>
      <PageTitle sub={t("member.events.sub")}>{t("member.nav.events")}</PageTitle>
      {list.length ? (
        <ul className="flex flex-col gap-3">
          {list.map((e) => (
            <li key={e.id}>
              <Tile>
                <p className="text-[17px] font-semibold">{e.title}</p>
                <p className="text-[14px] text-sand-600">
                  {formatDateTime(e.startsAt, m.church.timezone, dateLocale(t.locale))}
                  {e.location ? ` · ${e.location}` : ""}
                </p>
                {e.description && <p className="mt-2 line-clamp-3 text-[14px] text-sand-700">{e.description}</p>}
                {e.capacity !== null && !e.registered && <p className="mt-1 text-[13px] text-sand-500">{t.n("member.events.placesLeft", Math.max(e.capacity - e.places, 0))}</p>}
                <EventRegister
                  slug={slug}
                  eventId={e.id}
                  registered={e.registered}
                  status={e.status}
                  ticketCode={e.ticketCode}
                  guests={e.guests}
                  full={e.full}
                  waitlist={e.waitlist}
                  open={e.registrationOpen}
                />
              </Tile>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-[15px] text-sand-500">{t("member.nothingOnCalendar")}</p>
      )}
    </>
  );
}
