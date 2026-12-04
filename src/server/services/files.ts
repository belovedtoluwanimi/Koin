import "server-only";
import type { Tx } from "@/server/db";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import type { Ctx } from "@/server/authz/context";
import { getSessionUser } from "@/server/auth/session";
import { runAsSystem, runAsUser } from "@/server/db";
import { files, organizationMemberships } from "@/server/db/schema";
import { ValidationError } from "@/server/errors";
import { audit } from "./audit";
import { assertWithinLimit } from "./limits";

export const MAX_IMAGE_BYTES = 512 * 1024;

/** Detects the real image type from magic bytes. SVG is deliberately not accepted (script injection risk). */
export function sniffImageType(buf: Buffer): "image/png" | "image/jpeg" | "image/webp" | null {
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";
  if (buf.length >= 12 && buf.subarray(0, 4).toString("ascii") === "RIFF" && buf.subarray(8, 12).toString("ascii") === "WEBP") return "image/webp";
  return null;
}

/** Stores an uploaded image (e.g. church logo) for this organization. Returns the file id. */
export async function uploadImage(ctx: Ctx, file: File | null, opts: { isPublic: boolean; purpose: string; maxBytes?: number; tx?: Tx }) {
  if (!file || file.size === 0) throw new ValidationError("Choose an image to upload.");
  const max = opts.maxBytes ?? MAX_IMAGE_BYTES;
  if (file.size > max) throw new ValidationError(`That image is larger than ${max >= 1024 * 1024 ? `${Math.round(max / (1024 * 1024))} MB` : `${Math.round(max / 1024)} KB`}. Try a smaller version.`);
  const data = Buffer.from(await file.arrayBuffer());
  const contentType = sniffImageType(data);
  if (!contentType) throw new ValidationError("Upload a PNG, JPEG or WebP image.");
  const exec = async (tx: Tx) => {
    await assertWithinLimit(tx, ctx.orgId, "storageMb", Math.ceil(data.length / (1024 * 1024)));
    const [row] = await tx
      .insert(files)
      .values({ organizationId: ctx.orgId, uploadedById: ctx.userId, contentType, sizeBytes: data.length, isPublic: opts.isPublic, data })
      .returning({ id: files.id });
    await audit(tx, ctx, { action: "file.uploaded", summary: `Uploaded ${opts.purpose}`, resourceType: "file", resourceId: row!.id });
    return row!.id;
  };
  return opts.tx ? exec(opts.tx) : ctx.run(exec);
}

/**
 * Resolves a file for HTTP delivery. Public files (logos) are served to anyone;
 * private files only to active members of the file's church.
 */
export async function getFileForRequest(id: string) {
  if (!z.uuid().safeParse(id).success) return null;
  const [file] = await runAsSystem((tx) =>
    tx
      .select({ id: files.id, orgId: files.organizationId, contentType: files.contentType, isPublic: files.isPublic, data: files.data })
      .from(files)
      .where(eq(files.id, id))
      .limit(1),
  );
  if (!file) return null;
  if (file.isPublic) return file;
  const user = await getSessionUser();
  if (!user) return null;
  const [m] = await runAsUser(user.id, (tx) =>
    tx
      .select({ id: organizationMemberships.id })
      .from(organizationMemberships)
      .where(
        and(
          eq(organizationMemberships.organizationId, file.orgId),
          eq(organizationMemberships.userId, user.id),
          eq(organizationMemberships.status, "active"),
        ),
      )
      .limit(1),
  );
  return m ? file : null;
}
