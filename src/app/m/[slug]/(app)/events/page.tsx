import type { Metadata } from "next";
import { PageTitle, Tile } from "@/components/member/bits";
import { EventRegister } from "@/components/member/forms";
import { formatMoney } from "@/lib/money";
import { formatDateTime } from "@/lib/utils";
import { memberEvents } from "@/server/member/data";
import { requireMember } from "@/server/member/page";

export const metadata: Metadata = { title: "Events" };

export default async function MemberEventsPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const m = await requireMember(slug);
  const list = await memberEvents(m);
  return (
    <>
      <PageTitle sub="Register in a tap. You can bring guests too.">Events</PageTitle>
      {list.length ? (
        <ul className="flex flex-col gap-3">
          {list.map((e) => (
            <li key={e.id}>
              <Tile>
                <p className="text-[17px] font-semibold">{e.title}</p>
                <p className="text-[14px] text-sand-600">
                  {formatDateTime(e.startsAt, m.church.timezone)}
                  {e.location ? ` · ${e.location}` : ""}
                </p>
                {e.description && <p className="mt-2 line-clamp-3 text-[14px] text-sand-700">{e.description}</p>}
                {e.capacity !== null && !e.registered && <p className="mt-1 text-[13px] text-sand-500">{Math.max(e.capacity - e.places, 0)} places left</p>}
                <EventRegister
                  slug={slug}
                  eventId={e.id}
                  registered={e.registered}
                  status={e.status}
                  ticketCode={e.ticketCode}
                  guests={e.guests}
                  full={e.full}
                  waitlist={e.waitlist}
                  price={e.priceMinor ? formatMoney(e.priceMinor, e.currency) : null}
                  open={e.registrationOpen}
                />
              </Tile>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-[15px] text-sand-500">Nothing on the calendar just now.</p>
      )}
    </>
  );
}
