"use server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { ActionState } from "@/components/ui/form";
import { PROMO_COOKIE } from "@/lib/promo";
import { act, str } from "@/server/action";
import { getSessionUser } from "@/server/auth/session";
import { requireOrg } from "@/server/authz/context";
import { UnauthorizedError, ValidationError } from "@/server/errors";
import { lookupPromo, redeemPromo } from "@/server/services/billing";

/** Remembers the pilot code through sign-up, email verification and church setup. */
export async function claimPromoAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const code = str(fd, "code");
  const to = str(fd, "to");
  const res = await act(async () => {
    const check = await lookupPromo(code);
    if (!check.ok) throw new ValidationError(check.reason);
    (await cookies()).set(PROMO_COOKIE, code, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 24 * 30 });
  });
  if (res?.error) return res;
  redirect(to === "login" ? `/login?next=${encodeURIComponent(`/join/${code}`)}` : to === "onboarding" ? "/onboarding" : "/signup?next=/onboarding");
}

/** Signed in and already has a church: apply the link to it. */
export async function useForChurchAction(_: ActionState, fd: FormData): Promise<ActionState> {
  let slug = "";
  const res = await act(async () => {
    if (!(await getSessionUser())) throw new UnauthorizedError();
    const ctx = await requireOrg(str(fd, "slug"), "billing.manage");
    await redeemPromo(ctx.orgId, str(fd, "code"), ctx.userId);
    slug = ctx.org.slug;
    (await cookies()).delete(PROMO_COOKIE);
  });
  if (res?.error) return res;
  redirect(`/w/${slug}/admin/billing`);
}
