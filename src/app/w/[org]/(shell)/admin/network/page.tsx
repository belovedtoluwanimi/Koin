import { Network } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { AccessDenied } from "@/components/app/access-denied";
import { ConfirmAction } from "@/components/admin/kit";
import { CreateNetworkForm } from "@/components/networks/forms";
import { Card, PageHeader } from "@/components/ui/primitives";
import { leaveNetworkAction } from "@/app/networks/actions";
import { formatDate } from "@/lib/utils";
import { requireOrgPage } from "@/server/authz/context";
import { churchNetwork, networksAllowed } from "@/server/services/networks";

export const metadata: Metadata = { title: "Network" };

/** Administration → Network: the group of churches (branches) this church belongs to, if any. */
export default async function NetworkPage({ params, searchParams }: { params: Promise<{ org: string }>; searchParams: Promise<{ joined?: string }> }) {
  const { org } = await params;
  const { joined } = await searchParams;
  const ctx = await requireOrgPage(org);
  if (!ctx.can("organization.manage")) return <AccessDenied what="the network settings" />;
  const [n, plan] = await Promise.all([churchNetwork(ctx), networksAllowed(ctx)]);

  return (
    <div className="max-w-3xl">
      <PageHeader
        eyebrow="Administration"
        title="Network"
        description="If your church has branches, or belongs to a group of churches, a network lets its leaders see combined numbers for every church in one place."
      />
      {n ? (
        <div className="flex flex-col gap-6">
          {joined && (
            <div role="status" className="rounded-lg bg-success-soft px-4 py-3 text-[14px] text-success">
              {ctx.org.name} has joined {n.name}.
            </div>
          )}
          <Card className="p-5 sm:p-6" data-testid="network-card">
            <div className="flex items-start gap-4">
              <span className="grid size-11 shrink-0 place-items-center rounded-lg bg-sand-100 text-sand-700">
                <Network className="size-5" />
              </span>
              <div className="min-w-0 flex-1">
                <h2 className="text-[15px] font-semibold">Part of {n.name}</h2>
                <p className="mt-1 text-[13px] text-sand-600">{n.joinedAt ? `Joined ${formatDate(n.joinedAt)}. ` : ""}Its churches: {n.churches.map((c) => c.name).join(", ")}.</p>
              </div>
            </div>
            <div className="mt-5 rounded-md bg-sand-50 px-4 py-3 text-[14px] text-sand-700">
              <p className="font-medium text-ink">What the network can see</p>
              <p className="mt-1">
                Its admins ({n.admins.map((a) => a.name).join(", ")}) see this church&apos;s <strong>numbers only</strong>: how many people, visitors and new people, Sunday attendance, how many are in groups,
                open care cases and new prayer requests. They never see names, contact details, notes or prayer requests, and they can&apos;t change anything here.
              </p>
            </div>
            <div className="mt-5 flex flex-wrap items-center gap-3">
              {n.isAdmin && (
                <Link href={`/networks/${n.slug}`} className="text-[14px] font-medium text-emerald-700 hover:underline">
                  Open the network dashboard →
                </Link>
              )}
              <ConfirmAction
                action={leaveNetworkAction}
                values={{ slug: org }}
                trigger="Leave the network"
                triggerVariant="secondary"
                title={`Leave ${n.name}?`}
                description="The network's admins will stop seeing this church's numbers straight away. You can join again later with the network's link."
                confirmLabel="Leave"
              />
            </div>
          </Card>
        </div>
      ) : !plan.allowed ? (
        <Card className="p-5 sm:p-6" data-testid="network-plan">
          <h2 className="text-[15px] font-semibold">Branches come with Growth and above</h2>
          <p className="mt-1 text-[14px] text-sand-600">
            Starting or joining a network isn&apos;t part of the {plan.planName} plan.{" "}
            <Link href={`/w/${org}/admin/billing`} className="font-medium text-emerald-700 hover:underline">
              See the plans
            </Link>
            .
          </p>
        </Card>
      ) : (
        <div className="flex flex-col gap-6">
          <Card className="p-5 sm:p-6">
            <h2 className="text-[15px] font-semibold">Joining a network</h2>
            <p className="mt-1 text-[14px] text-sand-600">Ask the network&apos;s leaders for its link and open it while you&apos;re signed in. You&apos;ll see exactly what the network can see before you agree.</p>
          </Card>
          <Card className="p-5 sm:p-6">
            <h2 className="text-[15px] font-semibold">Start a network</h2>
            <p className="mt-1 mb-4 text-[14px] text-sand-600">
              For a church with branches, or a group of churches. {ctx.org.name} will be its first church, and you&apos;ll get a link to send to the other churches&apos; administrators.
            </p>
            <CreateNetworkForm slug={org} />
          </Card>
        </div>
      )}
    </div>
  );
}
