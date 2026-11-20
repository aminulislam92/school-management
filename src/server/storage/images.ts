// Cleans an uploaded image before we store it:
// - checks the real file type from its content (not the name or the browser's word),
// - shrinks big phone photos, and fixes rotation from the camera,
// - drops hidden data (GPS location, camera details) by re-encoding,
// - logo/signature: PNG (keeps a transparent background), fits inside the box;
// - student/staff photo: JPEG (much smaller for photos), cut to a 3:4 passport shape
//   so every photo is the same size on ID cards, admit cards and lists;
// - website gallery photo: JPEG kept whole (fits inside), plus a 4:3 thumbnail.
import "server-only";
import sharp from "sharp";

export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB before processing

export const IMAGE_SIZES = {
  logo: { width: 512, height: 512, crop: false },
  signature: { width: 600, height: 240, crop: false },
  photo: { width: 300, height: 400, crop: true },
  slide: { width: 2000, height: 800, crop: true }, // a picture of the home page's slider (T6.8), 5:2 JPEG
  gallery: { width: 1600, height: 1600, crop: false, jpeg: true }, // a gallery photo, whole (fits inside), JPEG
  thumb: { width: 600, height: 450, crop: true }, // its small 4:3 copy for the gallery's grid
  facility: { width: 1200, height: 900, crop: true }, // a facility's picture on the website, 4:3 JPEG
  document: { width: 2000, height: 2000, crop: false, jpeg: true }, // a photo of a paper (birth registration …, T10.4): readable, whole, JPEG
} as const;
export type ImageKind = keyof typeof IMAGE_SIZES;
export type SchoolImageKind = "logo" | "signature";

export type ImageResult =
  | { ok: true; data: Buffer; ext: "png" | "jpg" }
  | { ok: false; error: "tooBig" | "notImage" };

export async function cleanImage(input: Buffer, kind: ImageKind): Promise<ImageResult> {
  if (input.length > MAX_UPLOAD_BYTES) return { ok: false, error: "tooBig" };
  try {
    const meta = await sharp(input, { limitInputPixels: 40_000_000 }).metadata();
    if (!meta.format || !["jpeg", "png", "webp"].includes(meta.format)) return { ok: false, error: "notImage" };

    const { width, height, crop } = IMAGE_SIZES[kind];
    const image = sharp(input, { limitInputPixels: 40_000_000 }).rotate(); // follow the camera's orientation, then forget it
    if (crop) {
      // Fill the whole frame (3:4 photo, 5:2 slide: cut the extra sides off, centred); a transparent PNG gets a white background.
      const data = await image
        .resize({ width, height, fit: "cover", position: "centre" })
        .flatten({ background: "#ffffff" })
        .jpeg({ quality: 82, mozjpeg: true })
        .toBuffer();
      return { ok: true, data, ext: "jpg" };
    }
    if ("jpeg" in IMAGE_SIZES[kind]) {
      // A photo kept whole: shrunk to fit, JPEG (a PNG photo would be several times bigger).
      const data = await image
        .resize({ width, height, fit: "inside", withoutEnlargement: true })
        .flatten({ background: "#ffffff" })
        .jpeg({ quality: 82, mozjpeg: true })
        .toBuffer();
      return { ok: true, data, ext: "jpg" };
    }
    const data = await image
      .resize({ width, height, fit: "inside", withoutEnlargement: true })
      .png({ compressionLevel: 9 })
      .toBuffer();
    return { ok: true, data, ext: "png" };
  } catch {
    return { ok: false, error: "notImage" }; // broken or fake image
  }
}
