import "server-only";
import { timingSafeEqual } from "node:crypto";
import { env } from "@/server/env";

/** True when the request carries "Authorization: Bearer <CRON_SECRET>" (compared in constant time). */
export function cronAuthorized(req: Request): boolean {
  const secret = env().CRON_SECRET;
  if (!secret) return false;
  const a = Buffer.from(req.headers.get("authorization") ?? "");
  const b = Buffer.from(`Bearer ${secret}`);
  return a.length === b.length && timingSafeEqual(a, b);
}
