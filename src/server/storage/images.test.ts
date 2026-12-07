import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { cleanImage, PHOTO_MAX_BYTES } from "./images";

const photo = (w: number, h: number, format: "jpeg" | "png" | "webp" | "gif" = "jpeg") =>
  sharp({ create: { width: w, height: h, channels: 3, background: "#3366aa" } })
    .withMetadata({ exif: { IFD0: { Make: "PhoneCam" } } })
    [format]()
    .toBuffer();

/** A busy picture (random noise): the hardest thing to make small. */
const noise = (w: number, h: number) => {
  const raw = Buffer.alloc(w * h * 3);
  for (let i = 0; i < raw.length; i++) raw[i] = (i * 2654435761) >>> 24; // a fixed, noisy pattern
  return sharp(raw, { raw: { width: w, height: h, channels: 3 } }).jpeg({ quality: 90 }).toBuffer();
};

describe("cleanImage (T18.0: everything WebP)", () => {
  it("a logo: shrunk to fit, lossless WebP, without camera data", async () => {
    const r = await cleanImage(await photo(3000, 2000), "logo");
    expect(r.ok && r.ext).toBe("webp");
    if (!r.ok) return;
    const meta = await sharp(r.data).metadata();
    expect([meta.format, meta.width, meta.height]).toEqual(["webp", 512, 341]);
    expect(meta.exif).toBeUndefined();
  });

  it("a logo keeps its transparent background; a small one isn't enlarged; the signature box is wide", async () => {
    const clear = await sharp({ create: { width: 200, height: 100, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).png().toBuffer();
    const r = await cleanImage(clear, "logo");
    if (!r.ok) throw new Error("expected ok");
    expect([(await sharp(r.data).metadata()).hasAlpha, (await sharp(r.data).metadata()).width]).toEqual([true, 200]);
    const sig = await cleanImage(await photo(2000, 1000, "webp"), "signature");
    expect(sig.ok && [(await sharp(sig.data).metadata()).width, (await sharp(sig.data).metadata()).height]).toEqual([480, 240]);
  });

  it("refuses non-images, other formats and huge files", async () => {
    expect(await cleanImage(Buffer.from("<svg onload=alert(1)>"), "logo")).toEqual({ ok: false, error: "notImage" });
    expect(await cleanImage(Buffer.from("%PDF-1.7 fake"), "logo")).toEqual({ ok: false, error: "notImage" });
    expect(await cleanImage(await photo(10, 10, "gif"), "logo")).toEqual({ ok: false, error: "notImage" });
    expect(await cleanImage(Buffer.alloc(6 * 1024 * 1024), "logo")).toEqual({ ok: false, error: "tooBig" });
  });

  it("website pictures and papers' photos: WebP, cut or fitted to their size", async () => {
    const big = await noise(1600, 1200);
    const sizes: Record<string, [number, number]> = { gallery: [1600, 1200], document: [1600, 1200], facility: [1200, 900] };
    for (const kind of ["gallery", "document", "facility"] as const) {
      const r = await cleanImage(big, kind);
      if (!r.ok) throw new Error(kind);
      const meta = await sharp(r.data).metadata();
      expect([meta.format, meta.width, meta.height]).toEqual(["webp", ...sizes[kind]]);
    }
  }, 30_000);
});

describe("cleanImage: student / staff photo", () => {
  it("cuts any photo to a 300×400 passport frame as WebP, without camera data, well under 200 KB", async () => {
    for (const [w, h] of [[3000, 4000], [4000, 3000], [120, 160]]) {
      const r = await cleanImage(await photo(w, h), "photo");
      expect(r.ok && r.ext).toBe("webp");
      if (!r.ok) continue;
      const meta = await sharp(r.data).metadata();
      expect([meta.format, meta.width, meta.height]).toEqual(["webp", 300, 400]);
      expect(meta.exif).toBeUndefined();
      expect(r.data.length).toBeLessThan(40 * 1024);
    }
  });

  it("a busy photo (the hardest to squeeze) still ends at or under 200 KB", async () => {
    const big = await noise(900, 1200);
    const r = await cleanImage(big, "photo");
    if (!r.ok) throw new Error("expected ok");
    expect(r.data.length).toBeLessThanOrEqual(PHOTO_MAX_BYTES);
    expect(PHOTO_MAX_BYTES).toBe(200 * 1024);
  });

  it("a transparent PNG gets a white background", async () => {
    const png = await sharp({ create: { width: 300, height: 400, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).png().toBuffer();
    const r = await cleanImage(png, "photo");
    if (!r.ok) throw new Error("expected ok");
    const { data } = await sharp(r.data).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    expect([...data.subarray(0, 3)].every((v) => v > 245)).toBe(true);
  });

  it("refuses the same things as other images", async () => {
    expect(await cleanImage(Buffer.from("<svg onload=alert(1)>"), "photo")).toEqual({ ok: false, error: "notImage" });
    expect(await cleanImage(Buffer.alloc(6 * 1024 * 1024), "photo")).toEqual({ ok: false, error: "tooBig" });
  });
});
