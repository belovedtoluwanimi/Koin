import { Lock } from "lucide-react";
import { EmptyState } from "@/components/ui/primitives";

export function AccessDenied({ what = "this area" }: { what?: string }) {
  return (
    <EmptyState
      icon={<Lock />}
      title={`You don't have access to ${what}`}
      description="Your role doesn't include this yet. If you need it for your ministry, ask a church administrator."
    />
  );
}
