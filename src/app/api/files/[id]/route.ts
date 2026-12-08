import { getFileForRequest } from "@/server/services/files";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const file = await getFileForRequest(id);
  // Same response for "missing" and "not allowed" so ids can't be probed.
  if (!file) return new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });
  return new Response(file.data as Uint8Array<ArrayBuffer>, {
    headers: {
      "Content-Type": file.contentType,
      "Content-Length": String(file.data.length),
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; img-src 'self'; sandbox",
      "Content-Disposition": "inline",
      "Cache-Control": file.isPublic ? "public, max-age=86400, immutable" : "private, max-age=300",
    },
  });
}
