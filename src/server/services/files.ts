import "server-only";
import { randomUUID } from "node:crypto";
import type { Tx } from "@/server/db";
import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { effectivePermissions, type Ctx } from "@/server/authz/context";
import { getSessionUser } from "@/server/auth/session";
import { runAsSystem, runInTenant } from "@/server/db";
import { files, organizationMemberships, rolePermissions, roles } from "@/server/db/schema";
import { ValidationError } from "@/server/errors";
import { deleteObject, getObject, putObject, storageConfigured } from "@/server/storage";
import { audit } from "./audit";
import { assertWithinLimit } from "./limits";

export const MAX_IMAGE_BYTES = 512 * 1024;

const keyFor = (orgId: string, fileId: string) => `${orgId}/${fileId}`;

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
  const bytes = new Uint8Array(data.buffer, data.byteOffset, data.byteLength) as Uint8Array<ArrayBuffer>;
  const contentType = sniffImageType(data);
  if (!contentType) throw new ValidationError("Upload a PNG, JPEG or WebP image.");
  const exec = async (tx: Tx) => {
    await assertWithinLimit(tx, ctx.orgId, "storageMb", Math.ceil(data.length / (1024 * 1024)));
    // With file storage set up, the file goes to the bucket and only its details stay in the database.
    const id = randomUUID();
    let storageKey = storageConfigured() ? keyFor(ctx.orgId, id) : null;
    if (storageKey) {
      try {
        await putObject(storageKey, bytes, contentType);
      } catch (e) {
        // Storage is unhappy (wrong key, bucket or address): keep the file in the database so the
        // upload still works. The daily run moves it across once storage is fixed.
        console.error("[koin:files] file storage refused an upload; kept it in the database instead.", e instanceof Error ? e.message : e);
        storageKey = null;
      }
    }
    const [row] = await tx
      .insert(files)
      .values({ id, organizationId: ctx.orgId, uploadedById: ctx.userId, contentType, sizeBytes: data.length, isPublic: opts.isPublic, data: storageKey ? null : data, storageKey })
      .returning({ id: files.id });
    await audit(tx, ctx, { action: "file.uploaded", summary: `Uploaded ${opts.purpose}`, resourceType: "file", resourceId: row!.id });
    return row!.id;
  };
  return opts.tx ? exec(opts.tx) : ctx.run(exec);
}

/**
 * Resolves a file for HTTP delivery. Public files (logos, announcement pictures) are served to anyone;
 * private files (people's photos) only to active members of the file's church who can see the directory.
 * `sessionUser` is for tests; requests use the signed-in user.
 */
export async function getFileForRequest(id: string, sessionUser?: { id: string } | null) {
  if (!z.uuid().safeParse(id).success) return null;
  const [file] = await runAsSystem((tx) =>
    tx
      .select({ id: files.id, orgId: files.organizationId, contentType: files.contentType, isPublic: files.isPublic, data: files.data, storageKey: files.storageKey })
      .from(files)
      .where(eq(files.id, id))
      .limit(1),
  );
  if (!file) return null;
  if (file.isPublic) return withContent(file);
  const user = sessionUser === undefined ? await getSessionUser() : sessionUser;
  if (!user) return null;
  return (await canSeeDirectory(file.orgId, user.id)) ? withContent(file) : null;
}

/** Whether this user is an active member of the church with people.view (the same sum loadOrgContext does). */
async function canSeeDirectory(orgId: string, userId: string) {
  return runInTenant(orgId, userId, async (tx) => {
    const [m] = await tx
      .select({
        roleId: organizationMemberships.roleId,
        granted: organizationMemberships.grantedPermissions,
        revoked: organizationMemberships.revokedPermissions,
        isOwner: roles.isOwner,
      })
      .from(organizationMemberships)
      .innerJoin(roles, eq(roles.id, organizationMemberships.roleId))
      .where(
        and(
          eq(organizationMemberships.organizationId, orgId),
          eq(organizationMemberships.userId, userId),
          eq(organizationMemberships.status, "active"),
        ),
      )
      .limit(1);
    if (!m) return false;
    const rp = await tx.select({ key: rolePermissions.permissionKey }).from(rolePermissions).where(eq(rolePermissions.roleId, m.roleId));
    return effectivePermissions({ isOwner: m.isOwner, rolePermissions: rp.map((r) => r.key), granted: m.granted, revoked: m.revoked }).has("people.view");
  });
}

/** Fetches the file's bytes from wherever it is. */
async function withContent<T extends { data: Buffer | null; storageKey: string | null; contentType: string; isPublic: boolean }>(file: T) {
  const data = file.data ? new Uint8Array(file.data) : file.storageKey ? await getObject(file.storageKey) : null;
  return data ? { contentType: file.contentType, isPublic: file.isPublic, data } : null;
}

/** Removes files from file storage after their rows are deleted (best effort: a leftover is harmless). */
export async function deleteStoredFiles(keys: (string | null)[]) {
  for (const k of keys) if (k) await deleteObject(k);
}

/**
 * Moves files still kept in the database into file storage, a few at a time. Run by the frequent job
 * once file storage is set up; safe to run repeatedly and alongside itself.
 */
export async function moveFilesToStorage(limit = 25) {
  if (!storageConfigured()) return 0;
  const pending = await runAsSystem((tx) =>
    tx
      .select({ id: files.id, orgId: files.organizationId, contentType: files.contentType, data: files.data })
      .from(files)
      .where(isNull(files.storageKey))
      .limit(limit),
  );
  let moved = 0;
  for (const f of pending) {
    if (!f.data) continue;
    const key = keyFor(f.orgId, f.id);
    try {
      await putObject(key, new Uint8Array(f.data) as Uint8Array<ArrayBuffer>, f.contentType);
    } catch (e) {
      console.error(`[koin:files] couldn't move ${f.id} to file storage`, e);
      break; // Storage is unhappy: try again next run.
    }
    const [done] = await runAsSystem((tx) =>
      tx.update(files).set({ storageKey: key, data: null }).where(and(eq(files.id, f.id), isNull(files.storageKey))).returning({ id: files.id }),
    );
    if (done) moved++;
  }
  return moved;
}
