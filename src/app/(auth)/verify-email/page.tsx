import type { Metadata } from "next";
import { VerifyForm } from "@/components/auth/forms";

export const metadata: Metadata = { title: "Confirm your email" };

export default async function VerifyPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams;
  return (
    <>
      <h1 className="text-[28px] font-semibold tracking-tight">Confirm your email</h1>
      <p className="mt-1.5 mb-8 text-[15px] text-sand-600">One click and you&apos;re all set.</p>
      {token ? <VerifyForm token={token} /> : <p className="text-sm text-sand-600">This link is incomplete. Open the link from your email again.</p>}
    </>
  );
}
