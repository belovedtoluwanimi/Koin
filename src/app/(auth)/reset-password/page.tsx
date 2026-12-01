import type { Metadata } from "next";
import Link from "next/link";
import { ResetForm } from "@/components/auth/forms";

export const metadata: Metadata = { title: "Choose a new password" };

export default async function ResetPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams;
  return (
    <>
      <h1 className="text-[28px] font-semibold tracking-tight">Choose a new password</h1>
      <p className="mt-1.5 mb-8 text-[15px] text-sand-600">You&apos;ll be signed out of other devices.</p>
      {token ? (
        <ResetForm token={token} />
      ) : (
        <p className="text-sm text-sand-600">
          This link is incomplete.{" "}
          <Link href="/forgot-password" className="text-emerald-700 hover:underline">
            Request a new one
          </Link>
          .
        </p>
      )}
    </>
  );
}
