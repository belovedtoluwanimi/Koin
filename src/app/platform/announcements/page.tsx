import { ExternalLink, Mail } from "lucide-react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { RichText } from "@/components/announcements/rich-text";
import { KoinLogo } from "@/components/brand/logo";
import { DeletePlatformAnnouncement, PlatformAnnouncementForm } from "@/components/platform/announcement-form";
import { NotAllowed } from "@/components/platform/not-allowed";
import { PlatformNav } from "@/components/platform/platform-nav";
import { Badge, Card } from "@/components/ui/primitives";
import { formatDate, relative } from "@/lib/utils";
import { getSessionUser } from "@/server/auth/session";
import { canManagePilots } from "@/server/services/billing";
import { listPlatformAnnouncementsAdmin } from "@/server/services/platform-announcements";

export const metadata: Metadata = { title: "Announcements to churches", robots: { index: false } };

/** KOIN staff only: news for every church using KOIN (new features, maintenance, policy changes). */
export default async function PlatformAnnouncementsPage() {
  const user = await getSessionUser();
  if (!user) redirect("/login?next=/platform/announcements");
  if (!canManagePilots(user)) return <NotAllowed email={user.email} verified={user.emailVerified} />;
  const { items, reach, churches } = await listPlatformAnnouncementsAdmin(user);

  return (
    <main className="mx-auto max-w-5xl px-5 py-10 sm:px-8">
      <KoinLogo />
      <PlatformNav active="announcements" />
      <h1 className="mt-8 text-[28px] font-semibold tracking-tight">Announcements to churches</h1>
      <p className="mt-1.5 max-w-3xl text-[15px] text-sand-600">
        Tell every church using KOIN about new features, planned maintenance or changes to terms. It appears on each church&apos;s Announcements page marked &ldquo;From the KOIN
        team&rdquo;, with a badge until it&apos;s read. {churches.toLocaleString()} {churches === 1 ? "church" : "churches"} · {reach.everyone.toLocaleString()} team members ·{" "}
        {reach.leaders.toLocaleString()} owners and pastors.
      </p>

      <Card className="mt-8 p-5 sm:p-6">
        <h2 className="mb-4 font-semibold">New announcement</h2>
        <PlatformAnnouncementForm reach={reach} />
      </Card>

      <h2 className="mt-10 text-[13px] font-semibold uppercase tracking-[0.08em] text-sand-500">Posted</h2>
      {items.length === 0 ? (
        <p className="mt-3 text-[14px] text-sand-600">Nothing posted yet.</p>
      ) : (
        <ul className="mt-3 flex flex-col gap-3">
          {items.map((a) => {
            const audience = a.audience === "leaders" ? reach.leaders : reach.everyone;
            const expired = a.showUntil && a.showUntil < new Date();
            return (
              <li key={a.id}>
                <Card className="p-5" data-testid="platform-announcement">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {a.important && <Badge tone="warning">Important</Badge>}
                      <Badge tone="neutral">{a.audience === "leaders" ? "Owners and pastors" : "Everyone"}</Badge>
                      {a.showUntil && <Badge tone={expired ? "neutral" : "emerald"}>{expired ? "Ended" : "Shown"} until {formatDate(a.showUntil)}</Badge>}
                    </div>
                    <DeletePlatformAnnouncement id={a.id} />
                  </div>
                  <h3 className="mt-1 text-[17px] font-semibold">{a.title}</h3>
                  <RichText text={a.body} className="mt-1.5 text-[14px] leading-relaxed text-sand-700" />
                  {a.linkUrl && (
                    <a href={a.linkUrl} target="_blank" rel="noopener noreferrer" className="mt-2 inline-flex items-center gap-1 text-[14px] font-medium text-emerald-700 hover:underline">
                      {a.linkLabel || "Open link"} <ExternalLink className="size-3.5" />
                    </a>
                  )}
                  <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 border-t border-sand-100 pt-3 text-[13px] text-sand-500">
                    <span title={formatDate(a.createdAt)}>
                      {a.authorName ?? "KOIN team"} · {relative(a.createdAt)}
                    </span>
                    <span data-testid="platform-seen">
                      Seen by {a.readCount.toLocaleString()} of {audience.toLocaleString()}
                    </span>
                    {a.emailedCount !== null && (
                      <span className="inline-flex items-center gap-1">
                        <Mail className="size-3.5" /> Emailed to {a.emailedCount.toLocaleString()}
                      </span>
                    )}
                  </p>
                </Card>
              </li>
            );
          })}
        </ul>
      )}
    </main>
  );
}
