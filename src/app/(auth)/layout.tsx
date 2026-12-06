import type { Metadata } from "next";
import Link from "next/link";
import { KoinLogo, KoinMark } from "@/components/brand/logo";
import { ThemeToggle } from "@/components/theme/theme-switcher";

/** Sign-in, password and invitation pages aren't search results. Sign-up overrides this. */
export const metadata: Metadata = { robots: { index: false, follow: true } };

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[1fr_minmax(480px,560px)]">
      <aside className="theme-light relative hidden overflow-hidden bg-ink p-12 text-ivory lg:flex lg:flex-col lg:justify-between">
        <div className="pointer-events-none absolute -right-40 -bottom-40 size-[560px] rounded-full bg-[radial-gradient(circle,rgb(28_111_81/0.45),transparent_65%)]" />
        <Link href="/" className="relative">
          <KoinLogo tone="light" />
        </Link>
        <div className="relative max-w-md">
          <KoinMark className="mb-8 size-10 text-emerald-300" />
          <p className="font-serif text-[44px] leading-[1.05] tracking-tight">Don&apos;t just count people. <em className="text-emerald-200">Know people.</em></p>
          <p className="mt-6 text-[15px] leading-relaxed text-ivory/65">
            Follow-up, care, discipleship and prayer — gathered into one place, so no one who walks through your doors is forgotten.
          </p>
        </div>
        <p className="relative text-xs text-ivory/45">© KOIN · Church connection, made intentional</p>
      </aside>
      <main className="relative flex flex-col bg-ivory px-5 py-8 sm:px-10">
        <ThemeToggle className="absolute top-6 right-5 sm:right-8" />
        <Link href="/" className="lg:hidden">
          <KoinLogo />
        </Link>
        <div className="mx-auto flex w-full max-w-[400px] flex-1 flex-col justify-center py-10">{children}</div>
      </main>
    </div>
  );
}
