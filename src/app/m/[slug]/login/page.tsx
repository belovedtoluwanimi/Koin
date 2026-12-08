import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { MemberLogin } from "@/components/member/login";
import { getMember, memberChurch } from "@/server/member/auth";

export const metadata: Metadata = { title: "Sign in" };

export default async function MemberLoginPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const c = await memberChurch(slug);
  if (!c) notFound();
  if (await getMember(slug)) redirect(`/m/${slug}`);
  return (
    <main className="flex-1 py-10">
      <h1 className="font-serif text-[40px] leading-[1.05] sm:text-[48px]">
        Welcome to <em className="text-emerald-700">{c.name}.</em>
      </h1>
      <p className="mt-3 mb-8 text-[16px] text-sand-600">Sign in to see announcements and events, your groups, your prayer requests and your giving. No password needed.</p>
      <MemberLogin slug={slug} church={c.name} />
    </main>
  );
}
