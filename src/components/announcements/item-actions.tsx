"use client";
import { MoreHorizontal, Pin, PinOff, Trash2 } from "lucide-react";
import { useTransition } from "react";
import { deleteAnnouncementAction, pinAnnouncementAction } from "@/app/w/[org]/(shell)/announcements/actions";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";

/** Pin / unpin and remove, for people who post announcements. */
export function AnnouncementActions({ slug, id, pinned, title }: { slug: string; id: string; pinned: boolean; title: string }) {
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<{ error?: string; message?: string } | undefined>) =>
    start(async () => {
      const r = await fn();
      toast(r?.error ?? r?.message ?? "Done.", r?.error ? "error" : "success");
    });
  return (
    <details className="relative">
      <summary className="grid size-8 cursor-pointer list-none place-items-center rounded-md text-sand-500 hover:bg-sand-100" aria-label={`Options for ${title}`}>
        <MoreHorizontal className="size-4" />
      </summary>
      <div className="absolute right-0 z-10 mt-1 flex w-44 flex-col rounded-lg border border-sand-200 bg-surface p-1 shadow-pop">
        <Button variant="ghost" size="sm" className="justify-start" disabled={pending} onClick={() => run(() => pinAnnouncementAction(slug, id, !pinned))}>
          {pinned ? <PinOff /> : <Pin />} {pinned ? "Unpin" : "Pin to the top"}
        </Button>
        <Button
          variant="ghost"
          size="sm"
          className="justify-start text-danger"
          disabled={pending}
          onClick={() => {
            if (confirm(`Remove “${title}”? It disappears for the team and its public page is taken down. WhatsApp messages already sent stay sent.`)) run(() => deleteAnnouncementAction(slug, id));
          }}
        >
          <Trash2 /> Remove
        </Button>
      </div>
    </details>
  );
}
