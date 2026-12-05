import { ExternalLink, Megaphone, MessageCircle, Pin, Plus } from "lucide-react";
import Link from "next/link";
import { AnnouncementActions } from "@/components/announcements/item-actions";
import { FromKoin } from "@/components/announcements/from-koin";
import { RichText } from "@/components/announcements/rich-text";
import { Button } from "@/components/ui/button";
import { Badge, Card, EmptyState, PageHeader } from "@/components/ui/primitives";
import { cn, formatDate, relative } from "@/lib/utils";
import { requireOrgPage } from "@/server/authz/context";
import { listAnnouncements } from "@/server/services/announcements";
import { platformAnnouncementsFor } from "@/server/services/platform-announcements";

export const metadata = { title: "Announcements" };

export default async function AnnouncementsPage({ params, searchParams }: { params: Promise<{ org: string }>; searchParams: Promise<{ posted?: string }> }) {
  const { org } = await params;
  const { posted } = await searchParams;
  const ctx = await requireOrgPage(org);
  const [{ items, manager, team }, fromKoin] = await Promise.all([listAnnouncements(ctx), platformAnnouncementsFor(ctx)]);

  return (
    <div className="animate-rise mx-auto max-w-3xl">
      <PageHeader
        title="Announcements"
        description="News and notices for everyone serving at your church."
        actions={
          manager ? (
            <Button asChild>
              <Link href={`/w/${org}/announcements/new`}>
                <Plus /> New announcement
              </Link>
            </Button>
          ) : null
        }
      />
      {posted && (
        <p role="status" className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-[14px] text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200">
          Announcement posted. Everyone it&apos;s for has been notified.
        </p>
      )}
      {fromKoin.length > 0 && <FromKoin items={fromKoin} />}
      {items.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Megaphone />}
            title="No announcements yet"
            description={manager ? "Post your first announcement to the team, and send it to members on WhatsApp if you like." : "When your church leaders post an announcement, it appears here."}
          />
        </Card>
      ) : (
        <ul className="flex flex-col gap-5">
          {items.map((a) => (
            <li key={a.id} id={`a-${a.id}`} className="scroll-mt-6">
              <article className={cn("overflow-hidden rounded-xl border bg-surface shadow-card", a.important ? "border-amber-300 dark:border-amber-500/50" : "border-sand-200")}>
                {a.imageUrl && (
                  <a href={a.imageUrl} target="_blank" rel="noopener" className="block bg-sand-100">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={a.imageUrl} alt={`Picture for ${a.title}`} className="mx-auto max-h-[420px] w-full object-contain" />
                  </a>
                )}
                <div className="p-5 sm:p-6">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {a.pinned && (
                        <Badge tone="emerald">
                          <Pin className="size-3" /> Pinned
                        </Badge>
                      )}
                      {a.important && <Badge tone="warning">Important</Badge>}
                      {a.teamAudience === "leaders" && <Badge tone="neutral">Leaders</Badge>}
                      {a.teamAudience === "none" && <Badge tone="neutral">Members only</Badge>}
                    </div>
                    {manager && <AnnouncementActions slug={org} id={a.id} pinned={a.pinned} title={a.title} />}
                  </div>
                  <h2 className="mt-1 text-[19px] font-semibold tracking-tight">{a.title}</h2>
                  <RichText text={a.body} className="mt-2 text-[15px] leading-relaxed text-sand-700" />
                  {a.linkUrl && (
                    <Button asChild size="sm" className="mt-4">
                      <a href={a.linkUrl} target="_blank" rel="noopener noreferrer">
                        {a.linkLabel || "Open link"} <ExternalLink />
                      </a>
                    </Button>
                  )}
                  <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-sand-100 pt-3 text-[13px] text-sand-500">
                    <span title={formatDate(a.createdAt)}>
                      {a.authorName ?? "Someone"} · {relative(a.createdAt)}
                    </span>
                    {manager && a.teamAudience !== "none" && (
                      <span data-testid="seen-by">
                        Seen by {a.readCount} of {team}
                      </span>
                    )}
                    {manager && a.broadcastId && (
                      <Link href={`/w/${org}/messages/broadcasts/${a.broadcastId}`} className="inline-flex items-center gap-1 text-emerald-700 hover:underline">
                        <MessageCircle className="size-3.5" />
                        WhatsApp: {a.sent} of {a.recipients ?? 0} sent{a.failed ? ` · ${a.failed} failed` : ""}
                      </Link>
                    )}
                  </div>
                </div>
              </article>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
