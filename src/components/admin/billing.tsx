"use client";
import { changePlanAction } from "@/app/w/[org]/(shell)/admin/actions";
import { ActionForm } from "./kit";

export function PlanButton({ slug, code, label, variant }: { slug: string; code: string; label: string; variant: "primary" | "secondary" }) {
  return <ActionForm action={changePlanAction} values={{ slug, plan: code }} submit={label} submitVariant={variant} className="gap-3" />;
}
