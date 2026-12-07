"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { ActionState } from "@/components/ui/form";
import { act, str } from "@/server/action";
import { requireOrg } from "@/server/authz/context";
import { ValidationError } from "@/server/errors";
import { retryRun } from "@/server/services/automation-engine";
import * as studio from "@/server/services/automations";

const refresh = (slug: string) => revalidatePath(`/w/${slug}/admin/automations`, "layout");

function definition(fd: FormData) {
  try {
    return JSON.parse(str(fd, "definition"));
  } catch {
    throw new ValidationError("Something went wrong reading the form. Reload the page and try again.");
  }
}

export async function saveAutomationAction(slug: string, id: string | null, _: ActionState, fd: FormData): Promise<ActionState> {
  let saved: string | null = null;
  const res = await act(async () => {
    const ctx = await requireOrg(slug, "automations.manage");
    saved = await studio.saveAutomation(ctx, id, definition(fd));
    refresh(slug);
    return "Automation saved.";
  });
  // A new automation opens on its own page (switched off until you switch it on).
  if (res?.ok && !id && saved) redirect(`/w/${slug}/admin/automations/${saved}?created=1`);
  return res;
}

export async function setAutomationEnabledAction(slug: string, id: string, enabled: boolean): Promise<ActionState> {
  return act(async () => {
    const ctx = await requireOrg(slug, "automations.manage");
    await studio.setAutomationEnabled(ctx, id, enabled);
    refresh(slug);
    return enabled ? "Switched on." : "Switched off.";
  });
}

export async function deleteAutomationAction(slug: string, id: string): Promise<ActionState> {
  const res = await act(async () => {
    const ctx = await requireOrg(slug, "automations.manage");
    await studio.deleteAutomation(ctx, id);
    refresh(slug);
  });
  if (res?.ok) redirect(`/w/${slug}/admin/automations`);
  return res;
}

export async function retryRunAction(slug: string, runId: string): Promise<ActionState> {
  return act(async () => {
    const ctx = await requireOrg(slug, "automations.manage");
    const status = await retryRun(ctx, runId);
    refresh(slug);
    return status === "ok" ? "Retried. Every step has now worked." : "Retried, but a step still failed. See the details.";
  });
}

export async function previewAction(slug: string, conditions: unknown): Promise<ActionState> {
  return act(async () => {
    const ctx = await requireOrg(slug, "automations.manage");
    return { data: await studio.previewConditions(ctx, conditions) };
  });
}
