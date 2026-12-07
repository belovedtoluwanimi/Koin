import type { Metadata } from "next";
import Link from "next/link";
import { KoinLogo } from "@/components/brand/logo";

export const metadata: Metadata = { title: "Page not found", robots: { index: false, follow: true } };

/** Any address that doesn't exist (workspace pages have their own, inside the app). */
export default function NotFound() {
  return (
    <main className="grid min-h-dvh place-items-center bg-ivory px-5">
      <div className="max-w-md text-center">
        <Link href="/" className="inline-block">
          <KoinLogo />
        </Link>
        <h1 className="mt-10 text-[28px] font-semibold tracking-tight">We couldn&apos;t find that page.</h1>
        <p className="mt-2 text-[15px] text-sand-600">The link may be old or mistyped. Here are some places to start.</p>
        <nav className="mt-8 flex flex-wrap justify-center gap-3 text-sm font-medium" aria-label="Suggested pages">
          <Link href="/" className="rounded-md bg-emerald-700 px-4 py-2.5 text-white hover:bg-emerald-800">Home</Link>
          <Link href="/guide" className="rounded-md border border-sand-200 px-4 py-2.5 hover:bg-sand-50">User guide</Link>
          <Link href="/login" className="rounded-md border border-sand-200 px-4 py-2.5 hover:bg-sand-50">Sign in</Link>
        </nav>
      </div>
    </main>
  );
}
