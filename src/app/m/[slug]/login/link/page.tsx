import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { LinkSignIn } from "@/components/member/login";
import { getT } from "@/i18n/server";
import { memberChurch } from "@/server/member/auth";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const c = await memberChurch((await params).slug);
  return { title: (await getT(c?.language))("member.login.metaTitle") };
}

export default async function MemberLinkPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ t?: string }> }) {
  const { slug } = await params;
  const { t } = await searchParams;
  const c = await memberChurch(slug);
  if (!c) notFound();
  const tr = await getT(c.language);
  return (
    <main className="flex-1 py-10">
      <h1 className="font-serif text-[40px] leading-[1.05]">{tr("member.link.title", { name: c.name })}</h1>
      <p className="mt-3 mb-8 text-[16px] text-sand-600">{tr("member.link.intro")}</p>
      <LinkSignIn slug={slug} token={String(t ?? "")} />
    </main>
  );
}
