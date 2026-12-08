import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { LinkSignIn } from "@/components/member/login";
import { memberChurch } from "@/server/member/auth";

export const metadata: Metadata = { title: "Sign in" };

export default async function MemberLinkPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ t?: string }> }) {
  const { slug } = await params;
  const { t } = await searchParams;
  const c = await memberChurch(slug);
  if (!c) notFound();
  return (
    <main className="flex-1 py-10">
      <h1 className="font-serif text-[40px] leading-[1.05]">Sign in to {c.name}</h1>
      <p className="mt-3 mb-8 text-[16px] text-sand-600">Tap the button to finish signing in on this phone or computer.</p>
      <LinkSignIn slug={slug} token={String(t ?? "")} />
    </main>
  );
}
