import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { KoinLogo } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";
import { SubmitButton } from "@/components/ui/form";
import { destroyCurrentSession, getSessionUser } from "@/server/auth/session";
import { acceptInvitation, findInvitation } from "@/server/services/admin";
import { publicMessage } from "@/server/errors";

export const metadata: Metadata = { title: "Join your team", robots: { index: false } };

export default async function InvitePage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ error?: string }> }) {
  const { token } = await params;
  const { error } = await searchParams;
  const invite = await findInvitation(token);
  const user = await getSessionUser();

  async function accept() {
    "use server";
    const u = await getSessionUser();
    if (!u) redirect(`/login?next=/invite/${token}`);
    let slug: string;
    try {
      slug = (await acceptInvitation(u, token)).slug;
    } catch (e) {
      redirect(`/invite/${token}?error=${encodeURIComponent(publicMessage(e))}`);
    }
    redirect(`/w/${slug}`);
  }

  async function switchAccount() {
    "use server";
    await destroyCurrentSession();
    redirect(`/login?next=/invite/${token}`);
  }

  return (
    <div className="flex min-h-dvh flex-col bg-ivory px-5 py-8 sm:px-10">
      <KoinLogo />
      <div className="mx-auto flex w-full max-w-[440px] flex-1 flex-col justify-center py-10">
        {error && (
          <p role="alert" className="mb-6 rounded-md bg-danger-soft px-4 py-3 text-sm text-danger">
            {error.slice(0, 300)}
          </p>
        )}
        {!invite ? (
          <>
            <h1 className="text-[28px] font-semibold tracking-tight">This invitation isn&apos;t valid</h1>
            <p className="mt-2 text-[15px] text-sand-600">It may have expired or already been used. Ask your church administrator to send a new one.</p>
          </>
        ) : (
          <>
            <p className="mb-3 text-[13px] font-medium text-emerald-700">You&apos;re invited</p>
            <h1 className="text-[28px] font-semibold tracking-tight">Join {invite.orgName} on KOIN</h1>
            <p className="mt-2 mb-8 text-[15px] text-sand-600">
              You&apos;ve been invited as <strong className="text-ink">{invite.roleName}</strong> ({invite.email}).
            </p>
            {user ? (
              user.email.toLowerCase() === invite.email.toLowerCase() ? (
                <form action={accept}>
                  <SubmitButton size="lg" className="w-full">
                    Accept and continue
                  </SubmitButton>
                </form>
              ) : (
                <div className="flex flex-col gap-3">
                  <p className="rounded-md bg-warning-soft px-4 py-3 text-sm text-warning">
                    You&apos;re signed in as {user.email}. Sign in as {invite.email} to accept.
                  </p>
                  <form action={switchAccount}>
                    <SubmitButton size="lg" variant="secondary" className="w-full">
                      Sign out and switch account
                    </SubmitButton>
                  </form>
                </div>
              )
            ) : (
              <div className="flex flex-col gap-3">
                <Button asChild size="lg">
                  <Link href={`/signup?next=/invite/${token}&email=${encodeURIComponent(invite.email)}`}>Create your account</Link>
                </Button>
                <Button asChild size="lg" variant="secondary">
                  <Link href={`/login?next=/invite/${token}`}>I already have an account</Link>
                </Button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
