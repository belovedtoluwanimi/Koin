"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { ActionState } from "@/components/ui/form";
import { act, bool, list, str } from "@/server/action";
import { requireOrg } from "@/server/authz/context";
import { recordActivity } from "@/server/services/activity";
import { addPerson } from "@/server/services/followup";
import * as people from "@/server/services/people";
import * as tools from "@/server/services/people-tools";
import { erasePerson } from "@/server/services/person-erasure";
import { ValidationError } from "@/server/errors";
import { setPersonPhoto } from "@/server/services/membership";
import { reviewChangeRequest } from "@/server/services/member-changes";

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
    // Only on the full form: the quick add leaves it as it was.
    ...(fd.has("maritalStatus") ? { smsOptIn: bool(fd, "smsOptIn") } : {}),
    // Only present on the full form (not the compact quick-add).
    ...(fd.has("maritalStatus") ? { maritalStatus: str(fd, "maritalStatus") as "single", weddingAnniversary: str(fd, "weddingAnniversary") } : {}),
    ...(fd.has("membershipNumber") ? { membershipNumber: str(fd, "membershipNumber") } : {}),
    // The church's own fields, named "custom.<fieldId>". Only sent when the form showed them.
    ...(fd.has("customShown")
      ? { custom: Object.fromEntries([...fd.entries()].filter(([k, v]) => k.startsWith("custom.") && typeof v === "string").map(([k, v]) => [k.slice(7), String(v)])) }
      : {}),
  };
}

export async function personPhotoAction(slug: string, personId: string, _: ActionState, fd: FormData): Promise<ActionState> {
  const res = await act(async () => {
    const ctx = await requireOrg(slug, "people.edit");
    if (bool(fd, "remove")) {
      await setPersonPhoto(ctx, personId, null);
      return "Photo removed.";
    }
    const f = fd.get("photo");
    if (!(f instanceof File) || f.size === 0) throw new ValidationError("Choose a photo to upload.");
    await setPersonPhoto(ctx, personId, f);
    return "Photo saved.";
  });
  refreshWorkspace(slug);
  return res;
}

export async function createPersonAction(slug: string, _: ActionState, fd: FormData): Promise<ActionState> {
  let id = "";
  let dupes: Awaited<ReturnType<typeof tools.duplicatesFor>> = [];
  const res = await act(async () => {
    const ctx = await requireOrg(slug, "people.create");
    const input = personFromForm(fd);
    // Typed in by hand: check first whether they're already in KOIN.
    if (!bool(fd, "confirmDuplicate")) {
      dupes = await tools.duplicatesFor(ctx, input);
      if (dupes.length) return;
    }
    id = (await addPerson(ctx, input)).id;
  });
  if (res?.error) return res;
  if (dupes.length) return { error: "This might be someone who's already in KOIN. Open their record, or tick the box to add a new person anyway.", data: { duplicates: dupes } };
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

const FILTER_KEYS = ["q", "status", "tag", "group", "ministry", "age", "gender", "dateField", "field", "value", "from", "to"] as const;

/** Bulk changes from the People list: the ticked people, or everyone matching the filter. */
export async function bulkPeopleAction(slug: string, _: ActionState, fd: FormData): Promise<ActionState> {
  const res = await act(async () => {
    const ctx = await requireOrg(slug, "people.view");
    const scope = str(fd, "scope");
    const target: tools.BulkTarget =
      scope === "filter"
        ? { filter: Object.fromEntries(FILTER_KEYS.map((k) => [k, str(fd, `f_${k}`) || undefined])) }
        : { ids: list(fd, "ids") };
    const type = str(fd, "type");
    const value = str(fd, "value");
    const action =
      type === "add_tag" || type === "remove_tag" ? { type, tag: value } : type === "status" ? { type, status: value } : type === "leader" ? { type, userId: value || null } : type === "group" ? { type, groupId: value } : { type };
    const n = await tools.bulkUpdatePeople(ctx, target, action);
    return { message: `${type === "archive" ? "Archived" : "Updated"} ${n} ${n === 1 ? "person" : "people"}.`, data: { count: n } };
  });
  refreshWorkspace(slug);
  return res;
}

export async function restorePersonAction(slug: string, id: string): Promise<ActionState> {
  const res = await act(async () => {
    const ctx = await requireOrg(slug, "people.delete");
    const p = await tools.restorePerson(ctx, id);
    return `${p.firstName} is back in the directory.`;
  });
  refreshWorkspace(slug);
  return res;
}

/** Owner only: permanently erases an archived person and everything linked to them (name + password to confirm). */
export async function erasePersonAction(slug: string, id: string, _: ActionState, fd: FormData): Promise<ActionState> {
  const res = await act(async () => {
    const ctx = await requireOrg(slug, "people.delete");
    await erasePerson(ctx, id, { confirmName: str(fd, "confirmName"), password: str(fd, "password") });
    return "Permanently erased.";
  });
  refreshWorkspace(slug);
  return res;
}

export async function mergePeopleAction(slug: string, keepId: string, otherId: string): Promise<ActionState> {
  const res = await act(async () => {
    const ctx = await requireOrg(slug, "people.edit");
    await tools.mergePeople(ctx, keepId, otherId);
  });
  if (res?.error) return res;
  refreshWorkspace(slug);
  redirect(`/w/${slug}/people/${keepId}?merged=1`);
}

export async function reviewChangeAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return act(async () => {
    const slug = str(fd, "slug");
    const ctx = await requireOrg(slug, "people.edit");
    const approve = str(fd, "decision") === "approve";
    const personId = await reviewChangeRequest(ctx, str(fd, "id"), approve);
    refreshWorkspace(slug);
    revalidatePath(`/w/${slug}/people/${personId}`);
    return approve ? "Changes applied to their profile." : "Turned down. Nothing was changed.";
  });
}
