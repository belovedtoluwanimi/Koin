"use server";
import { revalidatePath } from "next/cache";
import type { ActionState } from "@/components/ui/form";
import { act, bool, list, str } from "@/server/action";
import { requireOrg } from "@/server/authz/context";
import * as serving from "@/server/services/serving";

const refresh = (slug: string) => revalidatePath(`/w/${slug}/serving`, "layout");
const slugOf = (fd: FormData) => str(fd, "slug");

export async function saveTeamAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return act(async () => {
    const ctx = await requireOrg(slugOf(fd), "serving.manage");
    const id = str(fd, "id") || null;
    await serving.saveTeam(ctx, id, { name: str(fd, "name"), description: str(fd, "description"), leaderId: str(fd, "leaderId"), isActive: !bool(fd, "archived") });
    refresh(ctx.org.slug);
    return id ? "Team saved." : "Team added. Now add its positions and people.";
  });
}

export async function savePositionAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return act(async () => {
    const ctx = await requireOrg(slugOf(fd));
    await serving.savePosition(ctx, str(fd, "teamId"), str(fd, "id") || null, { name: str(fd, "name"), needed: str(fd, "needed") || "1" });
    refresh(ctx.org.slug);
    return "Position saved.";
  });
}

export async function deletePositionAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return act(async () => {
    const ctx = await requireOrg(slugOf(fd));
    await serving.deletePosition(ctx, str(fd, "id"));
    refresh(ctx.org.slug);
    return "Position removed.";
  });
}

export async function addMembersAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return act(async () => {
    const ctx = await requireOrg(slugOf(fd));
    const n = await serving.addTeamMembers(ctx, str(fd, "teamId"), list(fd, "personIds"));
    refresh(ctx.org.slug);
    return n === 1 ? "Added to the team." : `${n} people added to the team.`;
  });
}

export async function removeMemberAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return act(async () => {
    const ctx = await requireOrg(slugOf(fd));
    await serving.removeTeamMember(ctx, str(fd, "teamId"), str(fd, "personId"));
    refresh(ctx.org.slug);
    return "Taken off the team.";
  });
}

export async function assignAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return act(async () => {
    const ctx = await requireOrg(slugOf(fd));
    const r = await serving.assign(ctx, { serviceId: str(fd, "serviceId"), date: str(fd, "date"), positionId: str(fd, "positionId"), personId: str(fd, "personId") });
    refresh(ctx.org.slug);
    if (r.sent) return `Asked ${r.name}. They'll get a message with a link to answer.`;
    const why = (r.reason ?? "").replace(/\.?$/, ".");
    return `${r.name} is on the rota, but the request couldn't be sent: ${why} Let them know yourself.`;
  });
}

export async function unassignAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return act(async () => {
    const ctx = await requireOrg(slugOf(fd));
    await serving.unassign(ctx, str(fd, "id"));
    refresh(ctx.org.slug);
    return "Taken off the rota.";
  });
}

export async function savePlanItemAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return act(async () => {
    const ctx = await requireOrg(slugOf(fd), "serving.manage");
    const id = str(fd, "id") || null;
    await serving.savePlanItem(ctx, str(fd, "serviceId"), str(fd, "date"), id, {
      kind: str(fd, "kind") as "other",
      title: str(fd, "title"),
      minutes: str(fd, "minutes"),
      leader: str(fd, "leader"),
      notes: str(fd, "notes"),
    });
    refresh(ctx.org.slug);
    return id ? "Saved." : "Added to the order of service.";
  });
}

export async function planItemAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return act(async () => {
    const ctx = await requireOrg(slugOf(fd), "serving.manage");
    const op = str(fd, "op");
    if (op === "delete") await serving.deletePlanItem(ctx, str(fd, "id"));
    else await serving.movePlanItem(ctx, str(fd, "id"), op === "up" ? "up" : "down");
    refresh(ctx.org.slug);
    return op === "delete" ? "Removed." : "";
  });
}

export async function copyPlanAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return act(async () => {
    const ctx = await requireOrg(slugOf(fd), "serving.manage");
    const r = await serving.copyPreviousPlan(ctx, str(fd, "serviceId"), str(fd, "date"));
    refresh(ctx.org.slug);
    return `Copied ${r.count} item${r.count === 1 ? "" : "s"} from ${serving.longDate(r.from)}.`;
  });
}

export async function addBlockoutAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return act(async () => {
    const ctx = await requireOrg(slugOf(fd), "serving.manage");
    const personId = str(fd, "personId");
    await serving.addBlockout(ctx, personId, { startsOn: str(fd, "startsOn"), endsOn: str(fd, "endsOn") || str(fd, "startsOn"), reason: str(fd, "reason") });
    revalidatePath(`/w/${ctx.org.slug}/people/${personId}`);
    refresh(ctx.org.slug);
    return "Dates away saved.";
  });
}

export async function removeBlockoutAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return act(async () => {
    const ctx = await requireOrg(slugOf(fd), "serving.manage");
    await serving.removeBlockout({ ctx }, str(fd, "id"));
    revalidatePath(`/w/${ctx.org.slug}/people/${str(fd, "personId")}`);
    refresh(ctx.org.slug);
    return "Removed.";
  });
}
