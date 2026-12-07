// T18.0: converting the pictures stored before WebP (.jpg / .png) — `npm run storage:webp`.
// Every place a picture's key is kept, row by row: the file is read, made WebP the same way a new
// upload is (logos and signatures lossless; student / staff / committee photos never over 200 KB;
// website pictures and papers' photos lossy at the upload's quality), stored under the same name
// ending .webp, the row moved to it (only if it still points at the old file), and only then the old
// file removed. PDFs and anything else are left alone. A missing file is counted, not fatal.
// Running it again finds nothing more. A system job: plain `db`; `schoolId` limits it to one school.
import "server-only";
import { db } from "@/lib/db";
import { getFileStore } from "./index";
import { IMAGE_SIZES, PHOTO_MAX_BYTES, webpOf } from "./images";

type Mode = { lossless: true } | { quality: number; cap?: number };
const PHOTO: Mode = { quality: IMAGE_SIZES.photo.quality, cap: PHOTO_MAX_BYTES };
const PICTURE: Mode = { quality: 80 };
const PAPER: Mode = { quality: IMAGE_SIZES.document.quality };

/** Where picture keys are kept, and how each is encoded. */
export const PICTURE_FIELDS = [
  { model: "school", fields: ["logoUrl", "signatureUrl"], mode: { lossless: true } as Mode, bySchool: "id" },
  { model: "student", fields: ["photoUrl"], mode: PHOTO },
  { model: "staff", fields: ["photoUrl"], mode: PHOTO },
  { model: "admissionApplication", fields: ["photoKey"], mode: PHOTO },
  { model: "committeeMember", fields: ["photoUrl"], mode: PHOTO },
  { model: "schoolWebsite", fields: ["headPhotoUrl", "chairPhotoUrl"], mode: PHOTO },
  { model: "siteSlide", fields: ["imageUrl"], mode: PICTURE },
  { model: "galleryPhoto", fields: ["imageUrl", "thumbUrl"], mode: PICTURE },
  { model: "facility", fields: ["imageUrl"], mode: PICTURE },
  { model: "staffDocument", fields: ["fileKey"], mode: PAPER },
  { model: "homework", fields: ["fileKey"], mode: PAPER },
  { model: "admissionDocument", fields: ["fileKey"], mode: PAPER },
] as const;

const OLD = /\.(?:jpe?g|png)$/i;
type Row = Record<string, unknown> & { id: number };
type Delegate = { findMany(args: object): Promise<Row[]>; updateMany(args: object): Promise<{ count: number }> };

export type WebpReport = { found: number; converted: number; missing: number; failed: number; bytesBefore: number; bytesAfter: number };

/** `apply: false` only counts (and reads the files to say how much would be saved). */
export async function convertToWebp(opts: { apply: boolean; schoolId?: number; log?: (line: string) => void }): Promise<WebpReport> {
  const store = getFileStore();
  const r: WebpReport = { found: 0, converted: 0, missing: 0, failed: 0, bytesBefore: 0, bytesAfter: 0 };
  for (const t of PICTURE_FIELDS) {
    const delegate = (db as unknown as Record<string, Delegate>)[t.model];
    const scope = opts.schoolId === undefined ? {} : "bySchool" in t ? { id: opts.schoolId } : { schoolId: opts.schoolId };
    for (const field of t.fields) {
      // only the older pictures (works for required and optional fields alike; the collation ignores case)
      const old = [".jpg", ".jpeg", ".png"].map((ext) => ({ [field]: { endsWith: ext } }));
      const rows = await delegate.findMany({ where: { ...scope, OR: old }, select: { id: true, [field]: true } });
      for (const row of rows) {
        const key = row[field];
        if (typeof key !== "string" || !OLD.test(key)) continue;
        r.found++;
        const body = await store.get(key);
        if (!body) {
          r.missing++;
          continue;
        }
        try {
          const webp = await webpOf(body, t.mode);
          r.bytesBefore += body.length;
          r.bytesAfter += webp.length;
          if (!opts.apply) continue;
          const next = key.replace(OLD, ".webp");
          await store.put(next, webp);
          const moved = await delegate.updateMany({ where: { id: row.id, [field]: key }, data: { [field]: next } });
          if (moved.count === 1) {
            await store.delete(key);
            r.converted++;
          } else await store.delete(next); // the row changed meanwhile: leave it be
        } catch (e) {
          r.failed++;
          opts.log?.(`  ${t.model}.${field} #${row.id} (${key}): ${e instanceof Error ? e.message : e}`);
        }
      }
    }
  }
  return r;
}
