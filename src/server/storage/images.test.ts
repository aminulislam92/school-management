import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { cleanImage } from "./images";

const photo = (w: number, h: number, format: "jpeg" | "png" | "webp" | "gif" = "jpeg") =>
  sharp({ create: { width: w, height: h, channels: 3, background: "#3366aa" } })
    .withMetadata({ exif: { IFD0: { Make: "PhoneCam" } } })
    [format]()
    .toBuffer();

describe("cleanImage", () => {
  it("shrinks a big photo to fit, as PNG, without camera data", async () => {
    const r = await cleanImage(await photo(3000, 2000), "logo");
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const meta = await sharp(r.data).metadata();
    expect([meta.format, meta.width, meta.height]).toEqual(["png", 512, 341]);
    expect(meta.exif).toBeUndefined();
  });

  it("does not enlarge a small image; signature box is wide", async () => {
    const small = await cleanImage(await photo(100, 50, "png"), "logo");
    expect(small.ok && (await sharp(small.data).metadata()).width).toBe(100);
    const sig = await cleanImage(await photo(2000, 1000, "webp"), "signature");
    expect(sig.ok && [(await sharp(sig.data).metadata()).width, (await sharp(sig.data).metadata()).height]).toEqual([480, 240]);
  });

  it("refuses non-images, other formats and huge files", async () => {
    expect(await cleanImage(Buffer.from("<svg onload=alert(1)>"), "logo")).toEqual({ ok: false, error: "notImage" });
    expect(await cleanImage(Buffer.from("%PDF-1.7 fake"), "logo")).toEqual({ ok: false, error: "notImage" });
    expect(await cleanImage(await photo(10, 10, "gif"), "logo")).toEqual({ ok: false, error: "notImage" });
    expect(await cleanImage(Buffer.alloc(6 * 1024 * 1024), "logo")).toEqual({ ok: false, error: "tooBig" });
  });
});

describe("cleanImage: student photo", () => {
  it("cuts any photo to a 300×400 passport frame as JPEG, without camera data", async () => {
    for (const [w, h] of [[3000, 4000], [4000, 3000], [120, 160]]) {
      const r = await cleanImage(await photo(w, h), "photo");
      expect(r.ok && r.ext).toBe("jpg");
      if (!r.ok) continue;
      const meta = await sharp(r.data).metadata();
      expect([meta.format, meta.width, meta.height]).toEqual(["jpeg", 300, 400]);
      expect(meta.exif).toBeUndefined();
      expect(r.data.length).toBeLessThan(60 * 1024);
    }
  });

  it("a transparent PNG gets a white background", async () => {
    const png = await sharp({ create: { width: 300, height: 400, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).png().toBuffer();
    const r = await cleanImage(png, "photo");
    if (!r.ok) throw new Error("expected ok");
    const { data } = await sharp(r.data).raw().toBuffer({ resolveWithObject: true });
    expect([...data.subarray(0, 3)].every((v) => v > 245)).toBe(true);
  });

  it("refuses the same things as other images", async () => {
    expect(await cleanImage(Buffer.from("<svg onload=alert(1)>"), "photo")).toEqual({ ok: false, error: "notImage" });
    expect(await cleanImage(Buffer.alloc(6 * 1024 * 1024), "photo")).toEqual({ ok: false, error: "tooBig" });
  });
});
