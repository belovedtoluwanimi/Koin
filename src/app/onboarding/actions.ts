"use server";
import { redirect } from "next/navigation";
import type { ActionState } from "@/components/ui/form";
import { act, str } from "@/server/action";
import { clientInfo, getSessionUser } from "@/server/auth/session";
import { UnauthorizedError } from "@/server/errors";
import { rateLimit } from "@/server/rate-limit";
import { createOrganization } from "@/server/services/organizations";

export async function createChurchAction(_: ActionState, fd: FormData): Promise<ActionState> {
  let slug = "";
  const res = await act(async () => {
    const user = await getSessionUser();
    if (!user) throw new UnauthorizedError();
    const { ip } = await clientInfo();
    await rateLimit(`create-org:${user.id}`, 5, 3600);
    await rateLimit(`create-org-ip:${ip}`, 10, 3600);
    const org = await createOrganization(user.id, { name: str(fd, "name") });
    slug = org.slug;
  });
  if (res?.error) return res;
  redirect(`/w/${slug}/setup?step=3`);
}
