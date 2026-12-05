import Link from "next/link";
import { KoinLogo } from "@/components/brand/logo";
import { Card } from "@/components/ui/primitives";

/** Shown instead of a blank "not found", so it's clear what to switch on. */
export function NotAllowed({ email, verified }: { email: string; verified: boolean }) {
  return (
    <main className="mx-auto max-w-2xl px-5 py-10 sm:px-8">
      <KoinLogo />
      <h1 className="mt-8 text-[28px] font-semibold tracking-tight">Pilot links are for the KOIN team</h1>
      <p className="mt-3 text-[15px] text-sand-600">
        You&apos;re signed in as <strong>{email}</strong>, which isn&apos;t on the KOIN team list yet.
      </p>
      <Card className="mt-6 p-5 sm:p-6" data-testid="platform-not-allowed">
        <h2 className="font-semibold">To give this account access</h2>
        <ol className="mt-3 list-decimal space-y-2 pl-5 text-[14px] text-sand-700">
          {!verified && <li>Verify this email address first (check your inbox for the KOIN verification email).</li>}
          <li>
            In Vercel, open the project → Settings → Environment Variables and add <code className="rounded bg-sand-100 px-1">PLATFORM_ADMIN_EMAILS</code> with this
            email as the value. Separate several emails with commas.
          </li>
          <li>Redeploy (Deployments → ⋯ → Redeploy), then reload this page.</li>
        </ol>
      </Card>
      <p className="mt-6 text-[14px]">
        <Link href="/app" className="font-medium text-emerald-700 hover:underline">Back to your church</Link>
      </p>
    </main>
  );
}
