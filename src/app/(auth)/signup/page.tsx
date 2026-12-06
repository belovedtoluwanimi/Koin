import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo";
import Link from "next/link";
import { SignupForm } from "@/components/auth/forms";

export const metadata: Metadata = {
  ...pageMetadata({
    path: "/signup",
    title: "Get started",
    description: "Create your church's KOIN account. Start on the free plan and bring follow-up, care, prayer and discipleship into one place.",
  }),
  robots: { index: true, follow: true },
};

export default async function SignupPage({ searchParams }: { searchParams: Promise<{ next?: string; email?: string }> }) {
  const { next, email } = await searchParams;
  return (
    <>
      <p className="mb-3 text-[13px] font-medium text-emerald-700">Step 1 of 10 · Your account</p>
      <h1 className="text-[28px] font-semibold tracking-tight">Start with KOIN</h1>
      <p className="mt-1.5 mb-8 text-[15px] text-sand-600">Create your account. Next, we&apos;ll set up your church.</p>
      <SignupForm next={next} email={email} />
      <p className="mt-8 text-center text-sm text-sand-600">
        Already have an account?{" "}
        <Link href={`/login${next ? `?next=${encodeURIComponent(next)}` : ""}`} className="font-medium text-emerald-700 hover:underline">
          Sign in
        </Link>
      </p>
    </>
  );
}
