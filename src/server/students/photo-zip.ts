// T2.22: the students' photos in one ZIP — the SAME students the list page shows for the same
// address (filters, and a teacher's own classes only), for the board's registration. Each photo a
// JPG named by roll and name; "ছবি নেই.csv" lists who has none. Personal data: audited.
import "server-only";
import type { Role } from "@prisma/client";
import sharp from "sharp";
import { getLocale, getTranslations } from "next-intl/server";
import { toDhakaYmd } from "@/lib/dates";
import { makeZip, type ZipEntry } from "@/lib/zip";
import { audit } from "@/server/audit";
import type { SchoolDb } from "@/server/db/school-db";
import { getFileStore } from "@/server/storage";
import { listFilterOptions, listSessions, studentListWhere, studentScope } from "./list";
import { parseStudentListParams } from "./list-query";
import { BOARD_PHOTO, PHOTO_ZIP_LIMIT, photoNamer, zipFileName, type PhotoSize } from "./photo-zip-rules";

type Params = Record<string, string | string[] | undefined>;
const ORDER = [{ class: { order: "asc" as const } }, { section: { name: "asc" as const } }, { roll: "asc" as const }, { id: "asc" as const }];

async function chosen(sdb: SchoolDb, user: { id: number; roles: readonly Role[] }, params: Params) {
  const query = parseStudentListParams(params);
  const { sessions, viewingIds } = await listSessions(sdb, query.sessionId);
  const scope = await studentScope(sdb, user, viewingIds);
  return { query, sessions, viewingIds, scope, where: studentListWhere(query, scope, viewingIds) };
}

/** For the button: how many on the list have a photo, how many don't. */
export async function photoCounts(sdb: SchoolDb, user: { id: number; roles: readonly Role[] }, params: Params) {
  const { where } = await chosen(sdb, user, params);
  const [total, withPhoto] = await Promise.all([sdb.enrollment.count({ where }), sdb.enrollment.count({ where: { AND: [where, { student: { photoUrl: { not: null } } }] } })]);
  return { total, withPhoto, missing: total - withPhoto, tooMany: total > PHOTO_ZIP_LIMIT };
}

/** One photo as a JPG: as it is (300×400), or the board's square — top kept (the face), under 100 KB. */
async function jpg(webp: Buffer, size: PhotoSize): Promise<Buffer> {
  const img = sharp(webp).rotate().flatten({ background: "#ffffff" });
  if (size === "asIs") return img.jpeg({ quality: 90, mozjpeg: true }).toBuffer();
  const square = await img.resize(BOARD_PHOTO.side, BOARD_PHOTO.side, { fit: "cover", position: "north" }).toBuffer();
  for (const quality of [90, 80, 70, 60, 50]) {
    const out = await sharp(square).jpeg({ quality, mozjpeg: true }).toBuffer();
    if (out.length <= BOARD_PHOTO.maxBytes) return out;
  }
  return sharp(square).jpeg({ quality: 40, mozjpeg: true }).toBuffer();
}

const csvCell = (v: string | number) => (/[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));

export async function studentPhotoZip(
  sdb: SchoolDb,
  school: { id: number },
  user: { id: number; roles: readonly Role[] },
  params: Params,
  size: PhotoSize,
  now = new Date(),
): Promise<{ ok: true; zip: Buffer; fileName: string; photos: number; missing: number } | { ok: false; error: "tooMany" | "none" }> {
  const { query, sessions, viewingIds, scope, where } = await chosen(sdb, user, params);
  const total = await sdb.enrollment.count({ where });
  if (total > PHOTO_ZIP_LIMIT) return { ok: false, error: "tooMany" };
  const rows = await sdb.enrollment.findMany({
    where,
    orderBy: ORDER,
    select: { roll: true, class: { select: { nameBn: true, nameEn: true } }, section: { select: { name: true } }, student: { select: { studentCode: true, nameBn: true, nameEn: true, photoUrl: true } } },
  });
  if (!rows.length) return { ok: false, error: "none" };

  const t = await getTranslations("studentPhotos");
  const bn = (await getLocale()) === "bn";
  const store = getFileStore();
  const name = photoNamer();
  const width = Math.max(2, String(Math.max(...rows.map((r) => r.roll))).length);
  const entries: ZipEntry[] = [];
  const missing: typeof rows = [];
  for (const r of rows) {
    const body = r.student.photoUrl ? await store.get(r.student.photoUrl).catch(() => null) : null;
    const photo = body ? await jpg(body, size).catch(() => null) : null;
    if (!photo) {
      missing.push(r);
      continue;
    }
    entries.push({ name: name({ roll: r.roll, nameEn: r.student.nameEn, nameBn: r.student.nameBn, code: r.student.studentCode }, width), data: photo });
  }
  if (missing.length) {
    const lines = [[t("csv.class"), t("csv.section"), t("csv.roll"), t("csv.name"), t("csv.code")], ...missing.map((r) => [bn ? r.class.nameBn : r.class.nameEn, r.section.name, r.roll, bn ? r.student.nameBn : r.student.nameEn, r.student.studentCode])];
    // the byte-order mark: Excel then reads the Bangla right
    entries.push({ name: `${t("missingFile")}.csv`, data: Buffer.from(`\uFEFF${lines.map((l) => l.map(csvCell).join(",")).join("\r\n")}\r\n`, "utf8") });
  }

  // the ZIP's name: the class (and section) when one is picked, the session, "ছবি"
  const options = await listFilterOptions(sdb, scope, viewingIds);
  const cls = query.classId ? options.classes.find((c) => c.id === query.classId) : null;
  const section = query.sectionId ? options.sections.find((x) => x.id === query.sectionId)?.name : null;
  const session = sessions.find((x) => x.id === viewingIds[0])?.name ?? toDhakaYmd(now).slice(0, 4);
  const fileName = zipFileName([cls ? (bn ? cls.nameBn : cls.nameEn) : null, section, session], t("word"));

  await audit(sdb, { schoolId: school.id, userId: user.id, action: "EXPORT", entity: "StudentPhoto", entityId: fileName, after: { photos: entries.length - (missing.length ? 1 : 0), missing: missing.length, size, filters: JSON.stringify(query) } });
  return { ok: true, zip: makeZip(entries, now), fileName, photos: rows.length - missing.length, missing: missing.length };
}
