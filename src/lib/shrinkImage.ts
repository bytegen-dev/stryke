import { MAX_LOGO } from "@/lib/agent/profile.ts";

const SIZE = 128;

/** A picture the person chose, cut to a centred square and shrunk to 128 pixels, as a data URL small enough to keep. Null when it cannot be read as an image. */
export async function shrink(file: File): Promise<string | null> {
  try {
    const bitmap = await createImageBitmap(file);
    const side = Math.min(bitmap.width, bitmap.height);
    const canvas = document.createElement("canvas");
    canvas.width = SIZE;
    canvas.height = SIZE;
    canvas.getContext("2d")?.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, SIZE, SIZE);
    bitmap.close();
    for (const type of ["image/webp", "image/png"]) {
      const url = canvas.toDataURL(type, 0.85);
      if (url.startsWith(`data:${type}`) && url.length <= MAX_LOGO) return url;
    }
  } catch {
    /* not an image */
  }
  return null;
}
