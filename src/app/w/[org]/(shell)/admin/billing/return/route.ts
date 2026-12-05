import { NextResponse } from "next/server";
import { appUrl } from "@/server/email";

/**
 * Paystack's full-page checkout (used only if the pop-up can't open) sends the
 * church back here (?reference=…). The payment page checks it with Paystack.
 */
export async function GET(req: Request, { params }: { params: Promise<{ org: string }> }) {
  const { org } = await params;
  const sp = new URL(req.url).searchParams;
  const reference = sp.get("reference") ?? sp.get("trxref") ?? "";
  return NextResponse.redirect(appUrl(`/w/${org}/admin/billing/paid?reference=${encodeURIComponent(reference)}`), 303);
}
