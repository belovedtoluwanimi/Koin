"use client";
import { Download, QrCode } from "lucide-react";
import { useTransition } from "react";
import { setCheckinAction } from "@/app/w/[org]/(shell)/attendance/actions";
import { CopyField } from "@/components/admin/kit";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";

function Toggle({ slug, occurrenceId, open, children, variant }: { slug: string; occurrenceId: string; open: boolean; children: React.ReactNode; variant: "primary" | "secondary" }) {
  const [pending, start] = useTransition();
  return (
    <Button
      size="sm"
      variant={variant}
      disabled={pending}
      onClick={() =>
        start(async () => {
          const r = await setCheckinAction(slug, occurrenceId, open);
          toast(r?.error ?? r?.message ?? "Done.", r?.error ? "error" : "success");
        })
      }
    >
      {children}
    </Button>
  );
}

/** Self check-in for one service: a QR code people scan at the door. */
export function CheckinCard({
  slug,
  occurrenceId,
  isOpen,
  url,
  svg,
  selfCount,
  isPast,
}: {
  slug: string;
  occurrenceId: string;
  isOpen: boolean;
  url: string | null;
  svg: string | null;
  selfCount: number;
  isPast: boolean;
}) {
  if (!isOpen) {
    return (
      <div className="flex flex-col gap-3">
        <p className="text-[13px] text-sand-600">
          Put a QR code on the screen or at the door. Members check in with their phone number; first-timers fill in a short form and their follow-up starts.
        </p>
        {selfCount > 0 && <p className="text-[13px] text-sand-600">{selfCount} checked themselves in.</p>}
        {isPast ? (
          <p className="text-[13px] text-sand-500">Check-in only works on the day of the service.</p>
        ) : (
          <div>
            <Toggle slug={slug} occurrenceId={occurrenceId} open variant="primary">
              <QrCode /> Open self check-in
            </Toggle>
          </div>
        )}
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-4" data-testid="checkin-open">
      {svg && (
        <div
          className="mx-auto size-48 rounded-md border border-sand-200 bg-white p-2 [&_svg]:size-full"
          role="img"
          aria-label="QR code for self check-in"
          dangerouslySetInnerHTML={{ __html: svg }}
        />
      )}
      {url && <CopyField value={url} label="Check-in link" />}
      <p className="text-[13px] text-sand-600">
        <span className="font-semibold text-ink tabular">{selfCount}</span> checked themselves in so far.
        {" "}It stays open until midnight on the day of the service.
      </p>
      <div className="flex flex-wrap gap-2">
        {svg && (
          <Button asChild size="sm" variant="secondary">
            <a href={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`} download="checkin-qr.svg">
              <Download /> Download QR
            </a>
          </Button>
        )}
        <Toggle slug={slug} occurrenceId={occurrenceId} open={false} variant="secondary">
          Close check-in
        </Toggle>
      </div>
    </div>
  );
}
