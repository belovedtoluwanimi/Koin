/**
 * Resizes an image to fit `box`×`box` and re-encodes it (WebP, falling back to JPEG) under ~450 KB,
 * so phone photos fit the 512 KB upload limit. Browser only.
 */
export async function compressImage(file: File, { box = 512, name = "image" }: { box?: number; name?: string } = {}): Promise<File> {
  if (!file.type.startsWith("image/")) throw new Error("not an image");
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, box / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  for (const [type, ext] of [["image/webp", "webp"], ["image/jpeg", "jpg"]] as const) {
    for (const quality of [0.9, 0.8, 0.65, 0.5]) {
      const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, type, quality));
      if (blob && blob.type === type && blob.size <= 450 * 1024) return new File([blob], `${name}.${ext}`, { type });
    }
  }
  throw new Error("could not compress");
}
