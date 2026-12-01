import type { Metadata } from "next";
import Link from "next/link";
import { ForgotForm } from "@/components/auth/forms";

export const metadata: Metadata = { title: "Reset password" };

export default function ForgotPage() {
  return (
    <>
      <h1 className="text-[28px] font-semibold tracking-tight">Reset your password</h1>
      <p className="mt-1.5 mb-8 text-[15px] text-sand-600">Enter your email and we&apos;ll send you a secure link.</p>
      <ForgotForm />
      <p className="mt-8 text-center text-sm">
        <Link href="/login" className="text-emerald-700 hover:underline">
          Back to sign in
        </Link>
      </p>
    </>
  );
}
