"use server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { ActionState } from "@/components/ui/form";
import { act, str } from "@/server/action";
import { clientInfo, getSessionUser } from "@/server/auth/session";
import { UnauthorizedError } from "@/server/errors";
import { rateLimit } from "@/server/rate-limit";
import { PROMO_COOKIE } from "@/lib/promo";
import { redeemPromo } from "@/server/services/billing";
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
    // Signed up through a pilot link: apply it to the new church. A link that
    // has since been used up doesn't stop the church being created.
    const jar = await cookies();
    const promo = jar.get(PROMO_COOKIE)?.value;
    if (promo) {
      await redeemPromo(org.id, promo, user.id).catch(() => {});
      jar.delete(PROMO_COOKIE);
    }
  });
  if (res?.error) return res;
  redirect(`/w/${slug}/setup?step=3`);
}
