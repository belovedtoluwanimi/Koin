import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getPublicChurch as findPublicOrganization } from "@/app/c/[slug]/org";
import { AwayForm, RemoveAway, ServeAnswer } from "@/components/public/serve-forms";
import { todayIn } from "@/lib/dates";
import { longDate, requestByToken } from "@/server/services/serving";

export const metadata: Metadata = { title: "Serving", robots: { index: false } };

const range = (a: string, b: string) => (a === b ? longDate(a) : `${longDate(a)} to ${longDate(b)}`);

/** The private link in a rota request: answer it, and say which dates you're away. */
export default async function ServePage({ params }: { params: Promise<{ slug: string; token: string }> }) {
  const { slug, token } = await params;
  const org = await findPublicOrganization(slug);
  if (!org) notFound();
  const r = await requestByToken(org.id, token);
  if (!r) {
    return (
      <>
        <h1 className="font-serif text-[40px] leading-[1.05]">This link isn&apos;t valid any more.</h1>
        <p className="mt-3 text-[16px] text-sand-600">You may have been taken off this rota. Please check with your team leader at {org.name}.</p>
      </>
    );
  }
  return (
    <div className="animate-rise">
      <h1 className="font-serif text-[40px] leading-[1.05] sm:text-[48px]">
        Hi {r.name}, <em className="text-emerald-700">can you serve?</em>
      </h1>
      <div className="mt-6 rounded-xl border border-sand-200 bg-surface p-5 shadow-card">
        <p className="text-[17px] font-semibold">
          {r.position} <span className="font-normal text-sand-500">· {r.team}</span>
        </p>
        <p className="mt-1 text-[15px] text-sand-700">
          {r.service}, {longDate(r.date)}
          {r.time ? ` at ${r.time}` : ""}
        </p>
        <p className="mt-3 text-[15px]" data-testid="serve-status">
          {r.status === "accepted" ? "✓ You said yes. Thank you!" : r.status === "declined" ? "You said you can't make it." : "We'd love to know if you can."}
          {r.reply && <span className="text-sand-500"> “{r.reply}”</span>}
        </p>
        {!r.past && (
          <div className="mt-5">
            <ServeAnswer slug={slug} token={token} status={r.status} />
          </div>
        )}
      </div>

      <section className="mt-10">
        <h2 className="text-[20px] font-semibold">Dates you&apos;re away</h2>
        <p className="mt-1 mb-4 text-[15px] text-sand-600">Tell us when you can&apos;t serve, and {r.churchName} won&apos;t ask you for those dates.</p>
        {r.blockouts.length > 0 && (
          <ul className="mb-5 divide-y divide-sand-100 rounded-lg border border-sand-200 bg-surface">
            {r.blockouts.map((b) => (
              <li key={b.id} className="flex items-center justify-between gap-3 px-4 py-2 text-[15px]">
                <span>
                  {range(b.startsOn, b.endsOn)}
                  {b.reason && <span className="text-sand-500"> · {b.reason}</span>}
                </span>
                <RemoveAway slug={slug} token={token} id={b.id} />
              </li>
            ))}
          </ul>
        )}
        <AwayForm slug={slug} token={token} today={todayIn(org.timezone)} />
      </section>
    </div>
  );
}
