// Cleans an uploaded image before we store it:
// - checks the real file type from its content (not the name or the browser's word),
// - shrinks big phone photos, and fixes rotation from the camera,
// - drops hidden data (GPS location, camera details) by re-encoding,
// - T18.0: every picture is stored as WebP, squeezed as far as it goes without the picture
//   looking worse (the encoder's best effort; a lighter one for big pictures, see webpOf):
//   - logo / signature: lossless WebP (keeps a transparent background and every line), fits the box;
//   - student / staff photo: a 3:4 passport cut (the same on ID cards, admit cards and lists),
//     lossy WebP — never more than PHOTO_MAX_BYTES (200 KB): the quality steps down only if needed,
//     never below a floor where faces start to smear (a 300×400 photo is ~20–40 KB anyway);
//   - website pictures, gallery, papers' photos: lossy WebP (papers a little sharper, for reading).
import "server-only";
import sharp from "sharp";

export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB before processing (a phone photo is welcome)
/** A stored student / staff photo is never bigger than this (T18.0). */
export const PHOTO_MAX_BYTES = 200 * 1024;

export const IMAGE_SIZES = {
  logo: { width: 512, height: 512, crop: false, lossless: true },
  signature: { width: 600, height: 240, crop: false, lossless: true },
  photo: { width: 300, height: 400, crop: true, quality: 82, cap: PHOTO_MAX_BYTES },
  slide: { width: 2000, height: 800, crop: true, quality: 80 }, // a picture of the home page's slider (T6.8), 5:2
  gallery: { width: 1600, height: 1600, crop: false, quality: 80 }, // a gallery photo, whole (fits inside)
  thumb: { width: 600, height: 450, crop: true, quality: 78 }, // its small 4:3 copy for the gallery's grid
  facility: { width: 1200, height: 900, crop: true, quality: 80 }, // a facility's picture on the website, 4:3
  cover: { width: 1280, height: 1280, crop: false, quality: 80 }, // T26.3: a Facebook video's cover picture (whole: a reel's is tall)
  popup: { width: 1200, height: 1200, crop: false, quality: 80 }, // T20.1: a website pop-up's picture (whole, fits inside)
  document: { width: 2000, height: 2000, crop: false, quality: 86 }, // a photo of a paper (birth registration …, T10.4): readable, whole
} as const;
export type ImageKind = keyof typeof IMAGE_SIZES;
export type SchoolImageKind = "logo" | "signature";

/** The quality steps a capped photo may take (each smaller), and no lower. */
const QUALITY_FLOOR = 60;

export type ImageResult =
  | { ok: true; data: Buffer; ext: "webp" }
  | { ok: false; error: "tooBig" | "notImage" };

/**
 * Encode a picture (already at its size) as WebP: lossless, or lossy at `quality` stepping down
 * (never below QUALITY_FLOOR) until it fits `cap`. Also used to convert older files (webp-convert.ts).
 */
export async function webpOf(input: Buffer, opts: { lossless: true } | { quality: number; cap?: number }): Promise<Buffer> {
  if ("lossless" in opts) return sharp(input).webp({ lossless: true, effort: 6 }).toBuffer();
  // The slowest, best effort for small pictures (photos, thumbnails); a big picture (a gallery
  // photo, a slide) takes a lighter one: a few percent bigger, several times quicker to save.
  const { width = 0, height = 0 } = await sharp(input).metadata();
  const effort = width * height > 600 * 600 ? 4 : 6;
  const encode = (quality: number) => sharp(input).webp({ quality, effort, smartSubsample: true }).toBuffer();
  let quality = opts.quality;
  let data = await encode(quality);
  while (opts.cap !== undefined && data.length > opts.cap && quality > QUALITY_FLOOR) {
    quality = Math.max(QUALITY_FLOOR, quality - 6);
    data = await encode(quality);
  }
  return data;
}

export async function cleanImage(input: Buffer, kind: ImageKind): Promise<ImageResult> {
  if (input.length > MAX_UPLOAD_BYTES) return { ok: false, error: "tooBig" };
  try {
    const meta = await sharp(input, { limitInputPixels: 40_000_000 }).metadata();
    if (!meta.format || !["jpeg", "png", "webp"].includes(meta.format)) return { ok: false, error: "notImage" };

    const size = IMAGE_SIZES[kind];
    const image = sharp(input, { limitInputPixels: 40_000_000 }).rotate(); // follow the camera's orientation, then forget it
    if ("lossless" in size) {
      // Logo / signature: every line kept, a transparent background stays transparent.
      const data = await image.resize({ width: size.width, height: size.height, fit: "inside", withoutEnlargement: true }).webp({ lossless: true, effort: 6 }).toBuffer();
      return { ok: true, data, ext: "webp" };
    }
    // Photos: fill the frame (cut the extra sides off, centred) or fit inside it; a transparent
    // picture gets a white background.
    const resized = await image
      .resize(size.crop ? { width: size.width, height: size.height, fit: "cover", position: "centre" } : { width: size.width, height: size.height, fit: "inside", withoutEnlargement: true })
      .flatten({ background: "#ffffff" })
      .toBuffer();
    const data = await webpOf(resized, { quality: size.quality, cap: "cap" in size ? size.cap : undefined });
    return { ok: true, data, ext: "webp" };
  } catch {
    return { ok: false, error: "notImage" }; // broken or fake image
  }
}
