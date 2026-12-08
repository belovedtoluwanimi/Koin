import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getPublicChurch as findPublicOrganization } from "@/app/c/[slug]/org";
import { dateLocale } from "@/i18n/config";
import { rich } from "@/i18n/rich";
import { getT } from "@/i18n/server";
import { AwayForm, RemoveAway, ServeAnswer } from "@/components/public/serve-forms";
import { todayIn } from "@/lib/dates";
import { longDate, requestByToken } from "@/server/services/serving";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const org = await findPublicOrganization((await params).slug);
  return { title: (await getT(org?.language))("public.serve.metaTitle"), robots: { index: false } };
}

/** The private link in a rota request: answer it, and say which dates you're away. */
export default async function ServePage({ params }: { params: Promise<{ slug: string; token: string }> }) {
  const { slug, token } = await params;
  const org = await findPublicOrganization(slug);
  if (!org) notFound();
  const [r, t] = await Promise.all([requestByToken(org.id, token), getT(org.language)]);
  const dl = dateLocale(t.locale);
  const range = (a: string, b: string) => (a === b ? longDate(a, dl) : t("public.serve.range", { from: longDate(a, dl), to: longDate(b, dl) }));
  if (!r) {
    return (
      <>
        <h1 className="font-serif text-[40px] leading-[1.05]">{t("public.serve.invalidTitle")}</h1>
        <p className="mt-3 text-[16px] text-sand-600">{t("public.serve.invalidBody", { name: org.name })}</p>
      </>
    );
  }
  return (
    <div className="animate-rise">
      <h1 className="font-serif text-[40px] leading-[1.05] sm:text-[48px]">
        {rich(t("public.serve.title"), { em: (c) => <em className="text-emerald-700">{c}</em>, name: r.name })}
      </h1>
      <div className="mt-6 rounded-xl border border-sand-200 bg-surface p-5 shadow-card">
        <p className="text-[17px] font-semibold">
          {r.position} <span className="font-normal text-sand-500">· {r.team}</span>
        </p>
        <p className="mt-1 text-[15px] text-sand-700">
          {r.time ? t("public.serve.whenAt", { service: r.service, date: longDate(r.date, dl), time: r.time }) : t("public.serve.when", { service: r.service, date: longDate(r.date, dl) })}
        </p>
        <p className="mt-3 text-[15px]" data-testid="serve-status">
          {r.status === "accepted" ? t("public.serve.accepted") : r.status === "declined" ? t("public.serve.declined") : t("public.serve.pending")}
          {r.reply && <span className="text-sand-500"> “{r.reply}”</span>}
        </p>
        {!r.past && (
          <div className="mt-5">
            <ServeAnswer slug={slug} token={token} status={r.status} />
          </div>
        )}
      </div>

      <section className="mt-10">
        <h2 className="text-[20px] font-semibold">{t("public.serve.awayTitle")}</h2>
        <p className="mt-1 mb-4 text-[15px] text-sand-600">{t("public.serve.awayIntro", { church: r.churchName })}</p>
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
