"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { ActionState } from "@/components/ui/form";
import { act, bool, list, str } from "@/server/action";
import { requireOrg } from "@/server/authz/context";
import { recordActivity } from "@/server/services/activity";
import { addPerson } from "@/server/services/followup";
import * as people from "@/server/services/people";

/** People feed the overview, reports and follow-up, so refresh the whole workspace. */
const refreshWorkspace = (slug: string) => revalidatePath(`/w/${slug}`, "layout");

function personFromForm(fd: FormData) {
  return {
    firstName: str(fd, "firstName"),
    lastName: str(fd, "lastName"),
    preferredName: str(fd, "preferredName"),
    email: str(fd, "email"),
    phone: str(fd, "phone"),
    dateOfBirth: str(fd, "dateOfBirth"),
    gender: str(fd, "gender"),
    address: str(fd, "address"),
    city: str(fd, "city"),
    status: (str(fd, "status") || "visitor") as "visitor",
    firstVisitAt: str(fd, "firstVisitAt"),
    joinedAt: str(fd, "joinedAt"),
    faithDecisionAt: str(fd, "faithDecisionAt"),
    assignedLeaderId: str(fd, "assignedLeaderId") || null,
    tags: str(fd, "tags")
      .split(",")
      .map((t) => t.trim().toLowerCase())
      .filter(Boolean),
    ministries: list(fd, "ministries"),
    notes: str(fd, "notes"),
    whatsappOptIn: bool(fd, "whatsappOptIn"),
    // Only present on the full form (not the compact quick-add).
    ...(fd.has("maritalStatus") ? { maritalStatus: str(fd, "maritalStatus") as "single", weddingAnniversary: str(fd, "weddingAnniversary") } : {}),
  };
}

export async function createPersonAction(slug: string, _: ActionState, fd: FormData): Promise<ActionState> {
  let id = "";
  const res = await act(async () => {
    const ctx = await requireOrg(slug, "people.create");
    id = (await addPerson(ctx, personFromForm(fd))).id;
  });
  if (res?.error) return res;
  refreshWorkspace(slug);
  redirect(`/w/${slug}/people/${id}`);
}

export async function updatePersonAction(slug: string, id: string, _: ActionState, fd: FormData): Promise<ActionState> {
  const res = await act(async () => {
    const ctx = await requireOrg(slug, "people.edit");
    await people.updatePerson(ctx, id, personFromForm(fd));
    return "Saved.";
  });
  refreshWorkspace(slug);
  return res;
}

export async function archivePersonAction(slug: string, id: string): Promise<ActionState> {
  const res = await act(async () => {
    const ctx = await requireOrg(slug, "people.delete");
    await people.archivePerson(ctx, id);
  });
  if (res?.error) return res;
  refreshWorkspace(slug);
  redirect(`/w/${slug}/people`);
}

export async function recordServiceAttendanceAction(slug: string, id: string, _: ActionState, fd: FormData): Promise<ActionState> {
  const res = await act(async () => {
    const ctx = await requireOrg(slug, "people.edit");
    const date = str(fd, "date") || new Date().toISOString().slice(0, 10);
    const added = await ctx.run(async (tx) => {
      const n = await people.recordAttendance(ctx, { personIds: [id], date, kind: "service" }, tx);
      if (n) await recordActivity(tx, ctx, { personId: id, type: "attendance", summary: "Attended a service", permission: "people.view", occurredAt: new Date(`${date}T10:00:00Z`) });
      return n;
    });
    return added ? "Attendance recorded." : "Already recorded for that day.";
  });
  refreshWorkspace(slug);
  return res;
}

export async function previewImportAction(slug: string, _: ActionState, fd: FormData): Promise<ActionState> {
  return act(async () => {
    const ctx = await requireOrg(slug, "people.create");
    const file = fd.get("file");
    const text = file instanceof File && file.size > 0 ? await file.text() : str(fd, "csv");
    const preview = await people.previewImport(ctx, text);
    return {
      data: {
        csv: text,
        valid: preview.valid,
        invalid: preview.invalid,
        duplicates: preview.duplicates,
        rows: preview.rows.slice(0, 200).map((r) => ({
          line: r.line,
          name: `${r.data.firstName ?? ""} ${r.data.lastName ?? ""}`.trim(),
          email: r.data.email ?? "",
          phone: r.data.phone ?? "",
          errors: r.errors,
          warnings: r.warnings ?? [],
          groups: (r.groups ?? []).map((g) => g.name),
          duplicateOf: r.duplicateOf ?? null,
        })),
      },
    };
  });
}

export async function commitImportAction(slug: string, _: ActionState, fd: FormData): Promise<ActionState> {
  const res = await act(async () => {
    const ctx = await requireOrg(slug, "people.create");
    const r = await people.commitImport(ctx, str(fd, "csv"));
    return `Imported ${r.imported} ${r.imported === 1 ? "person" : "people"}. ${r.skipped ? `${r.skipped} rows were skipped.` : ""}`;
  });
  refreshWorkspace(slug);
  return res;
}
