import { Megaphone, Plus } from "lucide-react";
import Link from "next/link";
import { AccessDenied } from "@/components/app/access-denied";
import { Button } from "@/components/ui/button";
import { Badge, Card, EmptyState, PageHeader } from "@/components/ui/primitives";
import { formatDateTime } from "@/lib/utils";
import { requireOrgPage } from "@/server/authz/context";
import { listBroadcasts } from "@/server/services/broadcasts";

export const metadata = { title: "Broadcasts" };

export default async function BroadcastsPage({ params }: { params: Promise<{ org: string }> }) {
  const { org } = await params;
  const ctx = await requireOrgPage(org);
  if (!ctx.can("messages.manage")) return <AccessDenied what="broadcasts" />;
  const rows = await listBroadcasts(ctx);
  const base = `/w/${org}/messages/broadcasts`;
  return (
    <div className="animate-rise">
      <PageHeader
        eyebrow="Messages"
        title="Broadcasts"
        description="Send one message to many people: a Sunday reminder, an event invitation, a word of encouragement."
        actions={
          <Button asChild>
            <Link href={`${base}/new`}>
              <Plus /> New broadcast
            </Link>
          </Button>
        }
      />
      {rows.length === 0 ? (
        <Card>
          <EmptyState icon={<Megaphone />} title="No broadcasts yet" description="Reach your members, a group or everyone who visited this month in one go." />
        </Card>
      ) : (
        <Card>
          <ul className="divide-y divide-sand-100">
            {rows.map((b) => (
              <li key={b.id}>
                <Link href={`${base}/${b.id}`} className="flex flex-col gap-1 px-4 py-4 hover:bg-sand-50 sm:flex-row sm:items-center sm:gap-4 sm:px-5">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{b.name}</p>
                    <p className="truncate text-[13px] text-sand-500">{b.body}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-sand-500">
                    <Badge>{b.channel === "email" ? "Email" : "WhatsApp"}</Badge>
                    {b.status === "sending" ? (
                      <Badge tone="warning">
                        {b.sent} of {b.totalCount} sent
                      </Badge>
                    ) : (
                      <Badge tone="emerald">
                        {b.sent + b.pending} of {b.totalCount} sent{b.failed ? ` · ${b.failed} failed` : ""}
                      </Badge>
                    )}
                    <span>{formatDateTime(b.createdAt, ctx.org.timezone)}</span>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}
