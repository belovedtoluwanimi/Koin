"use client";
import { Merge } from "lucide-react";
import { useTransition } from "react";
import { mergePeopleAction } from "@/app/w/[org]/(shell)/people/actions";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";

export function MergeButton({ slug, keepId, otherId, keepName, otherName }: { slug: string; keepId: string; otherId: string; keepName: string; otherName: string }) {
  const [pending, start] = useTransition();
  return (
    <Button
      disabled={pending}
      onClick={() => {
        if (!confirm(`Merge ${otherName} into ${keepName}? This can't be undone.`)) return;
        start(async () => {
          const r = await mergePeopleAction(slug, keepId, otherId);
          if (r?.error) toast(r.error, "error");
        });
      }}
    >
      <Merge /> {pending ? "Merging…" : "Merge records"}
    </Button>
  );
}
