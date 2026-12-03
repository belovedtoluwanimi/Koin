import { NextResponse } from "next/server";
import { requireOrg } from "@/server/authz/context";
import { appUrl } from "@/server/email";
import { confirmCheckout } from "@/server/services/billing";

/** Paystack sends the church back here after checkout (?reference=…). */
export async function GET(req: Request, { params }: { params: Promise<{ org: string }> }) {
  const { org } = await params;
  const reference = new URL(req.url).searchParams.get("reference") ?? new URL(req.url).searchParams.get("trxref") ?? "";
  const back = (q: string) => NextResponse.redirect(appUrl(`/w/${org}/admin/billing?${q}`), 303);
  try {
    const ctx = await requireOrg(org, "billing.manage");
    const r = await confirmCheckout(ctx, reference);
    if (r.status === "paid" || r.status === "already") return back("payment=success");
    if (r.status === "pending") return back("payment=pending");
    return back("payment=failed");
  } catch {
    return back("payment=error");
  }
}
