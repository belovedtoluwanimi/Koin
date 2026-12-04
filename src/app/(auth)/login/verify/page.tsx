import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { TwoFactorForm } from "@/components/auth/two-factor-form";
import { getPendingSession, getSessionUser } from "@/server/auth/session";

export const metadata: Metadata = { title: "Two-step verification", robots: { index: false } };

export default async function VerifyPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  if (await getSessionUser()) redirect(next?.startsWith("/") && !next.startsWith("//") ? next : "/app");
  const pending = await getPendingSession();
  if (!pending) redirect(`/login${next ? `?next=${encodeURIComponent(next)}` : ""}`);
  return (
    <>
      <h1 className="text-[28px] font-semibold tracking-tight">Enter your code</h1>
      <p className="mt-1.5 mb-8 text-[15px] text-sand-600">
        Open your authenticator app and enter the 6-digit code for KOIN ({pending.email}).
      </p>
      <TwoFactorForm next={next} />
      <p className="mt-8 text-center text-sm text-sand-600">
        Lost your phone? Enter one of your backup codes instead. No backup codes?{" "}
        <Link href="/contact" className="font-medium text-emerald-700 hover:underline">
          Contact us
        </Link>
        .
      </p>
    </>
  );
}
