import { CalendarClock, Download } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { KoinLogo } from "@/components/brand/logo";
import { CancelDeletionButton } from "@/components/admin/church-deletion";
import { Card } from "@/components/ui/primitives";
import { formatDate } from "@/lib/utils";
import { listMyOrganizations, requireOrgPage } from "@/server/authz/context";
import { daysUntil } from "@/server/services/church-deletion";

export const metadata: Metadata = { title: "Scheduled for deletion" };

/** Where everyone lands while a church is closed for deletion. The owner can cancel here. */
export default async function DeletingPage({ params }: { params: Promise<{ org: string }> }) {
  const { org } = await params;
  const ctx = await requireOrgPage(org, { allowWhileDeleting: true });
  const d = ctx.org.deletion;
  if (!d) redirect(`/w/${org}`);
  const others = (await listMyOrganizations(ctx.userId)).filter((o) => o.slug !== org);
  const daysLeft = daysUntil(d.scheduledFor);

  return (
    <main className="min-h-dvh bg-ivory px-4 py-10 sm:py-16">
      <div className="mx-auto max-w-xl">
        <Link href="/" aria-label="KOIN home" className="mb-8 inline-block">
          <KoinLogo />
        </Link>
        <Card className="overflow-hidden" data-testid="deletion-notice">
          <div className="bg-danger-soft px-6 py-6">
            <p className="text-[12px] font-semibold uppercase tracking-[0.12em] text-danger">Scheduled for deletion</p>
            <h1 className="mt-2 font-serif text-[30px] leading-tight">{ctx.org.name} is closed</h1>
            <p className="mt-2 text-[15px] text-sand-700">
              All of its information will be permanently erased on <strong data-testid="deletion-date">{formatDate(d.scheduledFor)}</strong>
              {daysLeft > 0 ? ` (in ${daysLeft} ${daysLeft === 1 ? "day" : "days"})` : ""}.
            </p>
          </div>
          <div className="flex flex-col gap-5 px-6 py-6 text-[14px] text-sand-700">
            {ctx.membership.isOwner ? (
              <>
                <p className="flex gap-3">
                  <CalendarClock className="mt-0.5 size-4 shrink-0 text-sand-500" />
                  <span>Changed your mind? Cancel the deletion and everything comes back just as it was: people, follow-up, groups, giving and settings.</span>
                </p>
                <CancelDeletionButton slug={org} />
                <div className="border-t border-sand-100 pt-5">
                  <p className="flex gap-3">
                    <Download className="mt-0.5 size-4 shrink-0 text-sand-500" />
                    <span>
                      Keep a copy before it&apos;s erased:{" "}
                      <a href={`/api/v1/orgs/${org}/people/export`} className="text-emerald-700 hover:underline">
                        people (CSV)
                      </a>{" "}
                      ·{" "}
                      <a href={`/api/v1/orgs/${org}/giving/export`} className="text-emerald-700 hover:underline">
                        giving (CSV)
                      </a>
                    </span>
                  </p>
                </div>
              </>
            ) : (
              <p>The church&apos;s owner has asked for it to be deleted. If you think this is a mistake, speak to them: they can cancel it until {formatDate(d.scheduledFor)}.</p>
            )}
            {others.length > 0 && (
              <div className="border-t border-sand-100 pt-5">
                <p className="mb-2 text-[13px] text-sand-500">Your other churches</p>
                <ul className="flex flex-col gap-1">
                  {others.map((o) => (
                    <li key={o.slug}>
                      <Link href={`/w/${o.slug}`} className="text-emerald-700 hover:underline">
                        {o.name}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </Card>
      </div>
    </main>
  );
}
