import type { Metadata } from "next";

export const metadata: Metadata = { title: "You're offline", robots: { index: false } };
export const dynamic = "force-static";

/** Shown by the service worker when a member page can't load and hasn't been opened before. */
export default function MemberOffline() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-[560px] flex-col justify-center bg-ivory px-6">
      <h1 className="font-serif text-[40px] leading-[1.05]">You&apos;re offline.</h1>
      <p className="mt-3 text-[16px] text-sand-600">This page needs a connection. Pages you&apos;ve opened before still work. Try again when you have signal.</p>
    </main>
  );
}
