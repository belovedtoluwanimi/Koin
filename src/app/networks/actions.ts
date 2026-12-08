"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { ActionState } from "@/components/ui/form";
import { act, str } from "@/server/action";
import { getSessionUser } from "@/server/auth/session";
import { requireOrg } from "@/server/authz/context";
import { UnauthorizedError } from "@/server/errors";
import * as networks from "@/server/services/networks";

async function me() {
  const user = await getSessionUser();
  if (!user) throw new UnauthorizedError();
  return user.id;
}

/* ── From a church's Administration → Network ── */

export async function createNetworkAction(_: ActionState, fd: FormData): Promise<ActionState> {
  let slug = "";
  const res = await act(async () => {
    const ctx = await requireOrg(str(fd, "slug"), "organization.manage");
    slug = (await networks.createNetwork(ctx, str(fd, "name"))).slug;
  });
  if (res?.error) return res;
  redirect(`/networks/${slug}`);
}

export async function leaveNetworkAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return act(async () => {
    const ctx = await requireOrg(str(fd, "slug"), "organization.manage");
    await networks.leaveNetwork(ctx);
    revalidatePath(`/w/${ctx.org.slug}/admin/network`);
    return "Your church has left the network.";
  });
}

/** From the join link: the chosen church joins. */
export async function joinNetworkAction(_: ActionState, fd: FormData): Promise<ActionState> {
  let church = "";
  const res = await act(async () => {
    const ctx = await requireOrg(str(fd, "church"), "organization.manage");
    await networks.joinNetwork(ctx, str(fd, "token"));
    church = ctx.org.slug;
  });
  if (res?.error) return res;
  redirect(`/w/${church}/admin/network?joined=1`);
}

/* ── From the network's own page (network admins) ── */

const refresh = (fd: FormData) => revalidatePath(`/networks/${str(fd, "network")}`);

export async function renameNetworkAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return act(async () => {
    await networks.renameNetwork(await me(), str(fd, "id"), str(fd, "name"));
    refresh(fd);
    return "Saved.";
  });
}

export async function newJoinLinkAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return act(async () => {
    await networks.newJoinLink(await me(), str(fd, "id"));
    refresh(fd);
    return "New link made. The old one no longer works.";
  });
}

export async function removeChurchAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return act(async () => {
    await networks.removeChurch(await me(), str(fd, "id"), str(fd, "orgId"));
    refresh(fd);
    return "Removed from the network.";
  });
}

export async function addAdminAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return act(async () => {
    const name = await networks.addAdmin(await me(), str(fd, "id"), str(fd, "email"));
    refresh(fd);
    return `${name} is now a network admin.`;
  });
}

export async function removeAdminAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return act(async () => {
    await networks.removeAdmin(await me(), str(fd, "id"), str(fd, "userId"));
    refresh(fd);
    return "Removed.";
  });
}
