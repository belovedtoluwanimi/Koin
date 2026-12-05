import { CalendarClock, Download, Lock, Mail, ShieldCheck, Trash2 } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { DeleteChurchForm } from "@/components/admin/church-deletion";
import { Card, PageHeader } from "@/components/ui/primitives";
import { planByCode } from "@/lib/plans";
import { formatDate } from "@/lib/utils";
import { requireOrgPage } from "@/server/authz/context";
import { DELETION_GRACE_DAYS, DELETION_REASONS, deletionSummary } from "@/server/services/church-deletion";

export const metadata: Metadata = { title: "Delete church" };

export default async function DeleteChurchPage({ params }: { params: Promise<{ org: string }> }) {
  const { org } = await params;
  const ctx = await requireOrgPage(org);
  const name = ctx.org.name;

  if (!ctx.membership.isOwner) {
    return (
      <>
        <PageHeader eyebrow="Administration" title="Delete church" />
        <Card className="max-w-2xl p-6 text-[15px] text-sand-700" data-testid="owner-only">
          Only the church&apos;s owner can delete {name}. If the church should be deleted, ask the owner, or ask them to make you an owner in Administration → Team.
        </Card>
      </>
    );
  }

  const s = await deletionSummary(ctx);
  const until = s.until;
  const plan = s.subscription ? planByCode(s.subscription.planCode) : null;
  const erased = [
    [s.people, "people, with their follow-up, care notes, prayer requests, attendance and history"],
    [s.team, s.team === 1 ? "team member's access" : "team members' access"],
    [s.groups, "groups, classes and fellowships"],
    [s.donations, "giving records"],
    [s.files, "pictures and files"],
  ] as const;

  return (
    <div className="max-w-3xl">
      <PageHeader eyebrow="Administration" title={`Delete ${name}`} description="Close this church's KOIN workspace and erase its information." />

      <div className="flex flex-col gap-6">
        <Card className="p-5 sm:p-6">
          <h2 className="font-semibold">Before you go</h2>
          <ul className="mt-3 flex flex-col gap-3 text-[14px] text-sand-700">
            <li className="flex gap-3">
              <Download className="mt-0.5 size-4 shrink-0 text-emerald-600" />
              <span>
                <strong className="font-medium text-ink">Download your information.</strong> Keep a copy of your{" "}
                <a href={`/api/v1/orgs/${org}/people/export`} className="text-emerald-700 hover:underline">
                  people (CSV)
                </a>{" "}
                and{" "}
                <a href={`/api/v1/orgs/${org}/giving/export`} className="text-emerald-700 hover:underline">
                  giving records (CSV)
                </a>
                . You can still download them while the church is waiting to be deleted.
              </span>
            </li>
            {plan && (
              <li className="flex gap-3">
                <ShieldCheck className="mt-0.5 size-4 shrink-0 text-emerald-600" />
                <span>
                  <strong className="font-medium text-ink">Only want to stop paying?</strong> You don&apos;t need to delete anything.{" "}
                  <Link href={`/w/${org}/admin/billing`} className="text-emerald-700 hover:underline">
                    Move to the Free plan
                  </Link>{" "}
                  and keep all your information.
                </span>
              </li>
            )}
          </ul>
        </Card>

        <Card className="p-5 sm:p-6">
          <h2 className="font-semibold">What happens</h2>
          <ol className="mt-4 flex flex-col gap-4 text-[14px] text-sand-700">
            <li className="flex gap-3">
              <Lock className="mt-0.5 size-4 shrink-0 text-sand-500" />
              <span>
                <strong className="font-medium text-ink">Today:</strong> {name} closes for the whole team, and its connect card and public pages stop working. Messages and automations stop.
                {plan && ` Your ${plan.name} plan stops renewing and the saved card is removed. The time already paid for isn't refunded (see our `}
                {plan && (
                  <Link href="/refunds" className="text-emerald-700 hover:underline">
                    refund policy
                  </Link>
                )}
                {plan && ")."}
              </span>
            </li>
            <li className="flex gap-3">
              <Mail className="mt-0.5 size-4 shrink-0 text-sand-500" />
              <span>
                <strong className="font-medium text-ink">Everyone on your team is told by email,</strong> so nobody is surprised. You get a reminder 3 days before the end.
              </span>
            </li>
            <li className="flex gap-3">
              <CalendarClock className="mt-0.5 size-4 shrink-0 text-sand-500" />
              <span>
                <strong className="font-medium text-ink">Until {formatDate(until)}:</strong> you can cancel at any time, and everything comes back just as it was.
              </span>
            </li>
            <li className="flex gap-3">
              <Trash2 className="mt-0.5 size-4 shrink-0 text-danger" />
              <span>
                <strong className="font-medium text-ink">On {formatDate(until)}:</strong> everything is permanently erased. It can&apos;t be recovered, not even by the KOIN team.
              </span>
            </li>
          </ol>
        </Card>

        <Card className="p-5 sm:p-6" data-testid="erase-summary">
          <h2 className="font-semibold">What will be erased</h2>
          <ul className="mt-3 grid gap-2 text-[14px] text-sand-700 sm:grid-cols-2">
            {erased.map(([n, what]) => (
              <li key={what}>
                <span className="font-semibold tabular text-ink">{n.toLocaleString()}</span> {what}
              </li>
            ))}
            <li>Your church profile, settings, roles, messages, events and announcements</li>
          </ul>
          <p className="mt-4 rounded-md bg-sand-50 px-3 py-2 text-[13px] text-sand-600">
            We keep only your payment records{s.payments ? ` (${s.payments})` : ""}, as the law requires for accounting. Team members keep their own KOIN sign-in, for any other church they belong to.
          </p>
        </Card>

        <Card className="border-danger/30 p-5 sm:p-6">
          <h2 className="mb-4 font-semibold text-danger">Delete {name}</h2>
          <DeleteChurchForm slug={org} name={name} reasons={DELETION_REASONS} graceDays={DELETION_GRACE_DAYS} />
        </Card>
      </div>
    </div>
  );
}
