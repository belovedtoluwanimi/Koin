import { NextResponse } from "next/server";
import { getSessionUser } from "@/server/auth/session";

/** Lets the static marketing pages know whether to show "Go to your dashboard". */
export async function GET() {
  const user = await getSessionUser();
  return NextResponse.json({ signedIn: !!user }, { headers: { "Cache-Control": "private, no-store" } });
}
