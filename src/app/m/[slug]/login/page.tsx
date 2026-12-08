import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { LanguagePicker } from "@/components/language-picker";
import { MemberLogin } from "@/components/member/login";
import { rich } from "@/i18n/rich";
import { getT } from "@/i18n/server";
import { getMember, memberChurch } from "@/server/member/auth";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const c = await memberChurch((await params).slug);
  return { title: (await getT(c?.language))("member.login.metaTitle") };
}

export default async function MemberLoginPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const c = await memberChurch(slug);
  if (!c) notFound();
  if (await getMember(slug)) redirect(`/m/${slug}`);
  const t = await getT(c.language);
  return (
    <main className="flex-1 py-10">
      <h1 className="font-serif text-[40px] leading-[1.05] sm:text-[48px]">
        {rich(t("common.welcomeTo"), { em: (c) => <em className="text-emerald-700">{c}</em>, name: c.name })}
      </h1>
      <p className="mt-3 mb-8 text-[16px] text-sand-600">{t("member.login.intro")}</p>
      <MemberLogin slug={slug} church={c.name} />
      <div className="mt-10 flex justify-center">
        <LanguagePicker />
      </div>
    </main>
  );
}
