import { Badge, type Tone } from "@/components/ui/primitives";
import { label } from "@/lib/constants";

const TONES: Record<string, Tone> = {
  visitor: "info",
  regular: "sage",
  member: "emerald",
  inactive: "neutral",
  open: "warning",
  assigned: "info",
  in_progress: "emerald",
  waiting: "neutral",
  resolved: "sage",
  reopened: "warning",
  new: "warning",
  praying: "emerald",
  follow_up: "info",
  answered: "sage",
  closed: "neutral",
  urgent: "danger",
  high: "warning",
  normal: "neutral",
  low: "neutral",
  active: "emerald",
  completed: "sage",
  paused: "neutral",
  withdrawn: "neutral",
  sent: "emerald",
  delivered: "emerald",
  read: "emerald",
  queued: "info",
  scheduled: "info",
  failed: "danger",
  not_sent: "warning",
  private: "dark",
  team: "neutral",
  community: "sage",
  anonymous: "neutral",
  registered: "info",
  attended: "emerald",
  cancelled: "neutral",
  waitlisted: "warning",
  pending_payment: "warning",
};

export function StatusBadge({ value, className }: { value: string; className?: string }) {
  return (
    <Badge tone={TONES[value] ?? "neutral"} className={className} dot={["urgent", "new", "open", "failed"].includes(value)}>
      {label(value)}
    </Badge>
  );
}
