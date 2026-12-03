"use server";
import { revalidatePath } from "next/cache";
import type { ActionState } from "@/components/ui/form";
import { act, list, str } from "@/server/action";
import { requireOrg } from "@/server/authz/context";
import * as hh from "@/server/services/households";

type Role = "head" | "spouse" | "child" | "other";
const role = (v: string): Role => (["head", "spouse", "child", "other"].includes(v) ? (v as Role) : "other");

const refresh = (slug: string, personId: string) => {
  revalidatePath(`/w/${slug}/people/${personId}`);
  revalidatePath(`/w/${slug}/people`);
  revalidatePath(`/w/${slug}`, "layout");
};

export async function createHouseholdAction(slug: string, personId: string, _: ActionState, fd: FormData): Promise<ActionState> {
  const res = await act(async () => {
    const ctx = await requireOrg(slug, "people.edit");
    await hh.createHousehold(ctx, personId, { name: str(fd, "name"), address: str(fd, "address") }, role(str(fd, "role")));
    return "Household created.";
  });
  refresh(slug, personId);
  return res;
}

export async function updateHouseholdAction(slug: string, personId: string, householdId: string, _: ActionState, fd: FormData): Promise<ActionState> {
  const res = await act(async () => {
    const ctx = await requireOrg(slug, "people.edit");
    await hh.updateHousehold(ctx, householdId, { name: str(fd, "name"), address: str(fd, "address"), primaryContactId: str(fd, "primaryContactId") || null });
    return "Household updated.";
  });
  refresh(slug, personId);
  return res;
}

export async function addHouseholdMembersAction(slug: string, personId: string, householdId: string, _: ActionState, fd: FormData): Promise<ActionState> {
  const res = await act(async () => {
    const ctx = await requireOrg(slug, "people.edit");
    const n = await hh.addHouseholdMembers(ctx, householdId, list(fd, "personId"), role(str(fd, "role")));
    return `Added ${n} ${n === 1 ? "person" : "people"} to the household.`;
  });
  refresh(slug, personId);
  return res;
}

export async function setHouseholdRoleAction(slug: string, personId: string, householdId: string, memberId: string, r: string): Promise<ActionState> {
  const res = await act(async () => {
    const ctx = await requireOrg(slug, "people.edit");
    await hh.setHouseholdRole(ctx, householdId, memberId, role(r));
  });
  refresh(slug, personId);
  return res;
}

export async function removeHouseholdMemberAction(slug: string, personId: string, householdId: string, memberId: string): Promise<ActionState> {
  const res = await act(async () => {
    const ctx = await requireOrg(slug, "people.edit");
    await hh.removeHouseholdMember(ctx, householdId, memberId);
    return "Removed from the household.";
  });
  refresh(slug, personId);
  return res;
}
