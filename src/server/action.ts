import "server-only";
import { unstable_rethrow } from "next/navigation";
import { ZodError } from "zod";
import type { ActionState } from "@/components/ui/form";
import { AppError, ValidationError, publicMessage } from "@/server/errors";
import { kickWorker } from "@/server/services/jobs";

/**
 * Wraps a server action body: maps validation and domain errors to a
 * human-readable ActionState, and never leaks internals to the client.
 */
export async function act(fn: () => Promise<string | void | { message?: string; data?: unknown }>): Promise<ActionState> {
  // Opportunistically deliver anything that has come due (scheduled messages, automation delays).
  kickWorker({ throttleMs: 60_000 });
  try {
    const r = await fn();
    if (typeof r === "string") return { ok: true, message: r };
    return { ok: true, ...(r ?? {}) };
  } catch (e) {
    unstable_rethrow(e);
    if (e instanceof ZodError) {
      const fieldErrors: Record<string, string[]> = {};
      for (const issue of e.issues) {
        const k = String(issue.path[0] ?? "form");
        (fieldErrors[k] ??= []).push(issue.message);
      }
      return { error: e.issues[0]?.message ?? "Please check the highlighted fields.", fieldErrors };
    }
    if (e instanceof ValidationError) return { error: e.message, fieldErrors: e.fieldErrors };
    if (!(e instanceof AppError)) console.error("[koin:action]", e);
    return { error: publicMessage(e) };
  }
}

export function str(fd: FormData, key: string): string {
  const v = fd.get(key);
  return typeof v === "string" ? v : "";
}
export function bool(fd: FormData, key: string): boolean {
  const v = fd.get(key);
  return v === "on" || v === "true" || v === "1";
}
export function list(fd: FormData, key: string): string[] {
  return fd.getAll(key).filter((v): v is string => typeof v === "string" && v !== "");
}

/** Only allow same-site relative redirects. */
export function safeNext(next: string | null | undefined, fallback = "/app"): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return fallback;
  return next;
}
