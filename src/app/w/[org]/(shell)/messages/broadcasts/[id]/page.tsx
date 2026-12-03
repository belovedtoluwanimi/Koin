import { ChevronLeft } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AccessDenied } from "@/components/app/access-denied";
import { StatusBadge } from "@/components/app/status";
import { TapThroughList } from "@/components/messages/broadcast";
import { Card, CardHeader, PageHeader, Stat } from "@/components/ui/primitives";
import { label } from "@/lib/constants";
import { formatDateTime } from "@/lib/utils";
import { requireOrgPage } from "@/server/authz/context";
import { NotFoundError } from "@/server/errors";
import { getBroadcast } from "@/server/services/broadcasts";

export const metadata = { title: "Broadcast" };

export default async function BroadcastPage({ params }: { params: Promise<{ org: string; id: string }> }) {
  const { org, id } = await params;
  const ctx = await requireOrgPage(org);
  if (!ctx.can("messages.manage")) return <AccessDenied what="broadcasts" />;
  const data = await getBroadcast(ctx, id).catch((e) => {
    if (e instanceof NotFoundError) notFound();
    throw e;
  });
  const { broadcast: b, recipients, manual, groupName } = data;
  const a = b.audience as { statuses?: string[]; tag?: string | null; ministry?: string | null };
  const audience = [a.statuses?.length ? a.statuses.map((s) => label(s)).join(", ") : "Everyone", groupName && `in ${groupName}`, a.ministry && `serving in ${a.ministry}`, a.tag && `tagged “${a.tag}”`]
    .filter(Boolean)
    .join(" · ");
  const count = (s: string[]) => recipients.filter((r) => r.status && s.includes(r.status)).length;
  return (
    <div className="animate-rise">
      <Link href={`/w/${org}/messages/broadcasts`} className="mb-3 inline-flex items-center gap-1 text-[13px] text-sand-500 hover:text-ink">
        <ChevronLeft className="size-4" /> Broadcasts
      </Link>
      <PageHeader title={b.name} description={`${b.channel === "email" ? "Email" : "WhatsApp"} · ${audience} · ${formatDateTime(b.createdAt, ctx.org.timezone)}`} />
      <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
        <Card>
          <CardHeader title={manual ? "Send from your WhatsApp" : "Recipients"} description={manual ? "Tap each person: WhatsApp opens with their message ready. Send it, come back, tap the next." : undefined} />
          <div className="px-5 pb-5">
            {manual ? (
              <TapThroughList slug={org} broadcastId={b.id} recipients={recipients.map((r) => ({ id: r.id, firstName: r.firstName, lastName: r.lastName, link: r.link, status: r.status }))} />
            ) : (
              <ul className="divide-y divide-sand-100">
                {recipients.map((r) => (
                  <li key={r.id} className="flex flex-wrap items-center gap-2 py-2.5 text-sm">
                    <Link href={`/w/${org}/people/${r.id}`} className="flex-1 hover:underline">
                      {r.firstName} {r.lastName}
                    </Link>
                    {r.statusReason && <span className="w-full text-xs text-warning sm:order-last">{r.statusReason}</span>}
                    {r.status && <StatusBadge value={r.status} />}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Card>
        <div className="flex flex-col gap-4">
          <Card className="grid grid-cols-2 gap-4 p-5">
            <Stat label="Recipients" value={b.totalCount} />
            <Stat label="Sent" value={count(["sent", "delivered", "read"])} />
            {!manual && <Stat label="Read" value={count(["read"])} />}
            {!manual && <Stat label="Failed" value={count(["failed", "not_sent"])} />}
          </Card>
          <Card className="p-5">
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-sand-500">Message</p>
            {b.subject && <p className="mb-1 text-sm font-medium">{b.subject}</p>}
            <p className="whitespace-pre-wrap text-[13px] leading-relaxed text-sand-700">{b.body}</p>
          </Card>
        </div>
      </div>
    </div>
  );
}
