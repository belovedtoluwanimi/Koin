import type { Metadata } from "next";
import { BellRing, CheckCheck } from "lucide-react";
import Link from "next/link";
import { PushStrip } from "@/components/app/push";
import { vapidKeys } from "@/server/services/push";
import { markAllReadAction, openNotificationAction } from "../admin/actions";
import { Button } from "@/components/ui/button";
import { SubmitButton } from "@/components/ui/form";
import { Card, EmptyState, PageHeader } from "@/components/ui/primitives";
import { cn, relative } from "@/lib/utils";
import { requireOrgPage } from "@/server/authz/context";
import { listNotifications } from "@/server/services/notifications";

export const metadata: Metadata = { title: "Notifications" };

export default async function NotificationsPage({ params }: { params: Promise<{ org: string }> }) {
  const { org } = await params;
  const ctx = await requireOrgPage(org);
  const items = await listNotifications(ctx, 50);
  const unread = items.filter((n) => !n.readAt).length;
  return (
    <>
      <PageHeader
        title="Notifications"
        description={unread ? `${unread} unread` : "Assignments, overdue follow-ups and escalations for you."}
        actions={
          <>
            <Button asChild variant="ghost" size="sm">
              <Link href={`/w/${org}/account#notifications`}>Preferences</Link>
            </Button>
            {unread > 0 && (
              <form action={markAllReadAction}>
                <input type="hidden" name="slug" value={org} />
                <SubmitButton variant="secondary" size="sm">
                  <CheckCheck /> Mark all read
                </SubmitButton>
              </form>
            )}
          </>
        }
      />
      <PushStrip slug={org} publicKey={vapidKeys()?.publicKey ?? null} />
      <Card>
        {items.length === 0 ? (
          <EmptyState icon={<BellRing />} title="You're all caught up" description="When someone is assigned to you or something needs your attention, it will appear here." />
        ) : (
          <ul className="divide-y divide-sand-100">
            {items.map((n) => (
              <li key={n.id}>
                <form action={openNotificationAction}>
                  <input type="hidden" name="slug" value={org} />
                  <input type="hidden" name="id" value={n.id} />
                  <input type="hidden" name="href" value={n.href ?? ""} />
                  <button type="submit" className="flex w-full items-start gap-3 px-4 py-4 text-left transition-colors hover:bg-sand-50 sm:px-5">
                    <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", n.readAt ? "bg-transparent" : "bg-emerald-600")} aria-hidden />
                    <span className="min-w-0 flex-1">
                      <span className={cn("block text-sm", n.readAt ? "text-sand-700" : "font-medium text-ink")}>
                        {n.title}
                        {!n.readAt && <span className="sr-only"> (unread)</span>}
                      </span>
                      {n.body && <span className="mt-0.5 block text-[13px] text-sand-500">{n.body}</span>}
                    </span>
                    <time className="shrink-0 text-xs text-sand-400" dateTime={n.createdAt.toISOString()}>
                      {relative(n.createdAt)}
                    </time>
                  </button>
                </form>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
