import type { Metadata } from "next";
import Link from "next/link";
import { KoinLogo } from "@/components/brand/logo";
import { JoinNetworkForm } from "@/components/networks/forms";
import { Card } from "@/components/ui/primitives";
import { listMyOrganizations, loadOrgContext, requireUserPage } from "@/server/authz/context";
import { db } from "@/server/db";
import { organizations } from "@/server/db/schema";
import { inArray } from "drizzle-orm";
import { networkByToken } from "@/server/services/networks";

export const metadata: Metadata = { title: "Join a network", robots: { index: false } };

/** A church's administrator agrees to join a network, after seeing exactly what it will be able to see. */
export default async function JoinNetworkPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const user = await requireUserPage(`/networks/join/${token}`);
  const n = await networkByToken(token);
  const orgs = await listMyOrganizations(user.id);
  // Churches this person can manage, and which network (if any) each is already in.
  const managed = [];
  for (const o of orgs) {
    const ctx = await loadOrgContext(user, o.slug);
    if (ctx?.can("organization.manage") && !ctx.org.demo) managed.push(o);
  }
  const inNetwork = managed.length
    ? new Map((await db().select({ id: organizations.id, networkId: organizations.networkId }).from(organizations).where(inArray(organizations.id, managed.map((o) => o.id)))).map((r) => [r.id, r.networkId]))
    : new Map<string, string | null>();
  const free = managed.filter((o) => !inNetwork.get(o.id));
  const already = managed.filter((o) => n && inNetwork.get(o.id) === n.id);

  return (
    <div className="flex min-h-dvh flex-col bg-ivory px-5 py-8 sm:px-10">
      <KoinLogo />
      <div className="mx-auto flex w-full max-w-[520px] flex-1 flex-col justify-center py-10">
        {!n ? (
          <Card className="p-6 text-[15px]" data-testid="join-invalid">
            <h1 className="text-xl font-semibold">This link doesn&apos;t work any more</h1>
            <p className="mt-2 text-sand-600">Ask the network&apos;s leaders for a new link.</p>
          </Card>
        ) : (
          <>
            <p className="mb-3 text-[13px] font-medium text-emerald-700">Join a network</p>
            <h1 className="text-[28px] font-semibold tracking-tight">Join {n.name}?</h1>
            <div className="mt-6 rounded-lg border border-sand-200 bg-surface p-5 text-[14px] text-sand-700">
              <p className="font-medium text-ink">What the network&apos;s admins will see</p>
              <p className="mt-1">
                Your church&apos;s <strong>numbers only</strong>: how many people, visitors and new people, Sunday attendance, how many are in groups, open care cases, new prayer requests and the month&apos;s giving
                total.
              </p>
              <p className="mt-3 font-medium text-ink">What they won&apos;t see</p>
              <p className="mt-1">Names, contact details, notes, prayer requests, care cases or anything about a person. They can&apos;t change anything in your church, and you can leave whenever you like.</p>
            </div>
            {already.length > 0 && (
              <p className="mt-4 text-[14px] text-sand-600">
                Already in {n.name}: {already.map((o) => o.name).join(", ")}.
              </p>
            )}
            {free.length ? (
              <JoinNetworkForm token={token} network={n.name} churches={free.map((o) => ({ slug: o.slug, name: o.name }))} />
            ) : (
              <p className="mt-6 text-[14px] text-sand-600" data-testid="join-none">
                {managed.length
                  ? "Your churches are already in a network. To move one, leave its current network first in Administration → Network."
                  : "Only a church's administrators can join it to a network. Ask your church's administrator to open this link."}
              </p>
            )}
            {orgs[0] && (
              <p className="mt-8 text-center text-sm text-sand-600">
                <Link className="text-emerald-700 hover:underline" href={`/w/${orgs[0].slug}`}>
                  Not now
                </Link>
              </p>
            )}
          </>
        )}
      </div>
    </div>
  );
}
