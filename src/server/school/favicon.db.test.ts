// npm run test:db — each site's tab icon: the school's logo made square at the asked size; no logo
// (or the main site): the plain book on the website colour; unknown sizes fall back to 48.
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { getFileStore } from "@/server/storage";
import { faviconSize, siteIcon } from "./favicon";

const run = Date.now().toString(36);
let S: number;
let dir: string;
const pixel = async (png: Buffer, x: number, y: number) => {
  const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const i = (y * info.width + x) * 4;
  return { width: info.width, height: info.height, rgba: [data[i], data[i + 1], data[i + 2], data[i + 3]] };
};

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "favicon-"));
  vi.stubEnv("STORAGE_DRIVER", "local");
  vi.stubEnv("STORAGE_DIR", dir);
  S = (await db.school.create({ data: { code: `fv-${run}`, nameBn: "আইকন", nameEn: "Icon", levels: [] } })).id;
}, 60_000);

afterAll(async () => {
  await db.storedFile.deleteMany({ where: { schoolId: S } });
  await db.schoolWebsite.deleteMany({ where: { schoolId: S } });
  await db.school.delete({ where: { id: S } });
  vi.unstubAllEnvs();
  await rm(dir, { recursive: true, force: true });
});

describe("the site icon", () => {
  it("sizes: the known ones, else 48", () => {
    expect([faviconSize("32"), faviconSize("180"), faviconSize("999"), faviconSize(null), faviconSize("abc")]).toEqual([32, 180, 48, 48, 48]);
  });

  it("a wide red logo: square, the logo in the middle, clear above and below", async () => {
    const key = `schools/${S}/logo-${run}ab.webp`;
    await getFileStore().put(key, await sharp({ create: { width: 400, height: 200, channels: 3, background: "#ff0000" } }).webp({ lossless: true }).toBuffer());
    const png = await siteIcon({ id: S, logoUrl: key }, 64);
    const middle = await pixel(png, 32, 32);
    expect([middle.width, middle.height]).toEqual([64, 64]);
    expect(middle.rgba[0]).toBeGreaterThan(200);
    expect(middle.rgba[3]).toBe(255);
    expect((await pixel(png, 32, 2)).rgba[3]).toBe(0); // the clear band
  });

  it("no logo (or a missing file): the book on the website colour; the main site green", async () => {
    await db.schoolWebsite.create({ data: { schoolId: S, theme: "green" } });
    const own = await pixel(await siteIcon({ id: S, logoUrl: null }, 32), 2, 16);
    const missing = await pixel(await siteIcon({ id: S, logoUrl: `schools/${S}/logo-gone.webp` }, 32), 2, 16);
    const main = await pixel(await siteIcon(null, 32), 2, 16);
    for (const p of [own, missing, main]) expect([p.width, p.rgba.slice(0, 3)]).toEqual([32, [0x0b, 0x6b, 0x4b]]);
  });
});
