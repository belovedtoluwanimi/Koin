import type { Metadata } from "next";
import Link from "next/link";
import { LoginForm } from "@/components/auth/forms";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; reason?: string }> }) {
  const { next, reason } = await searchParams;
  return (
    <>
      <h1 className="text-[28px] font-semibold tracking-tight">Welcome back</h1>
      <p className="mt-1.5 mb-8 text-[15px] text-sand-600">Sign in to your church workspace.</p>
      {reason === "idle" && (
        <p role="status" className="-mt-4 mb-6 rounded-md bg-warning-soft px-3 py-2.5 text-sm text-warning">
          You were signed out because you hadn&apos;t used KOIN for a while. Your church asks for this to keep its information safe.
        </p>
      )}
      <LoginForm next={next} />
      <p className="mt-8 text-center text-sm text-sand-600">
        New to KOIN?{" "}
        <Link href={`/signup${next ? `?next=${encodeURIComponent(next)}` : ""}`} className="font-medium text-emerald-700 hover:underline">
          Start with KOIN
        </Link>
      </p>
    </>
  );
}
