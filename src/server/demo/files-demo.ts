// Development only (T18.6): made-up files for a test school, so the file manager, the trash, the
// storage card and the super admin's storage page have something to show. Through the real rules
// (setPhoto — pictures shrunk to WebP and registered by the storage — and trashFile): photos for up
// to 12 studying students and 4 staff members (drawn here: a coloured silhouette, no real person),
// two leftover pictures no page uses (unused), and one student's photo in the trash. Running it
// again adds nothing: the first leftover marks a run (a photo put in the trash would otherwise get a
// new one); only people without a photo get one, up to those numbers; the trash only when empty.
import sharp from "sharp";
import { forSchool } from "@/server/db/school-db";
import { trashFile } from "@/server/files/trash";
import { setPhoto } from "@/server/students/photo";
import { getFileStore } from "@/server/storage";

const STUDENT_PHOTOS = 12;
const STAFF_PHOTOS = 4;
const COLOURS = ["#2563eb", "#059669", "#d97706", "#7c3aed", "#db2777", "#0891b2", "#65a30d", "#dc2626"];

/** A 600×800 portrait placeholder: a plain background and a head-and-shoulders shape. */
export function portrait(n: number) {
  const bg = COLOURS[n % COLOURS.length];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="800" viewBox="0 0 600 800">
    <defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${bg}" stop-opacity="0.35"/><stop offset="1" stop-color="${bg}" stop-opacity="0.8"/></linearGradient></defs>
    <rect width="600" height="800" fill="url(#g)"/>
    <circle cx="300" cy="300" r="${130 + (n % 3) * 8}" fill="#f8fafc" fill-opacity="0.92"/>
    <path d="M60 800 C60 560 180 500 300 500 C420 500 540 560 540 800 Z" fill="#f8fafc" fill-opacity="0.92"/>
  </svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}

export async function fillFilesDemo(schoolId: number) {
  const sdb = forSchool(schoolId);
  const admin = await sdb.user.findFirst({ where: { isActive: true, roles: { some: { role: "ADMIN" } } }, orderBy: { id: "asc" }, select: { id: true } });
  if (!admin) throw new Error("The school has no admin login.");
  const out = { studentPhotos: 0, staffPhotos: 0, unused: 0, trashed: 0 };
  const leftover = (n: number) => `schools/${schoolId}/students/demo-unused-${n}.webp`;
  if (await sdb.storedFile.findFirst({ where: { key: leftover(1) }, select: { id: true } })) return out; // ran before

  const haveStudents = await sdb.student.count({ where: { status: "ACTIVE", photoUrl: { not: null } } });
  const students = await sdb.student.findMany({ where: { status: "ACTIVE", photoUrl: null }, orderBy: { id: "asc" }, take: Math.max(0, STUDENT_PHOTOS - haveStudents), select: { id: true } });
  for (const [i, s] of students.entries()) {
    const r = await setPhoto(sdb, schoolId, "student", s.id, await portrait(i), admin.id);
    if (r.ok) out.studentPhotos++;
  }
  const haveStaff = await sdb.staff.count({ where: { photoUrl: { not: null } } });
  const staff = await sdb.staff.findMany({ where: { photoUrl: null }, orderBy: { id: "asc" }, take: Math.max(0, STAFF_PHOTOS - haveStaff), select: { id: true } });
  for (const [i, s] of staff.entries()) {
    const r = await setPhoto(sdb, schoolId, "staff", s.id, await portrait(i + 5), admin.id);
    if (r.ok) out.staffPhotos++;
  }

  // Leftovers: pictures no page points at (an old upload kept by mistake).
  for (const n of [1, 2]) {
    const key = leftover(n);
    if (await sdb.storedFile.findFirst({ where: { key }, select: { id: true } })) continue;
    await getFileStore().put(key, await sharp(await portrait(n + 2)).webp({ quality: 80 }).toBuffer());
    out.unused++;
  }

  // One student's photo in the trash (restore it from /admin/files/trash).
  if (!(await sdb.storedFile.count({ where: { deletedAt: { not: null } } }))) {
    const last = await sdb.student.findFirst({ where: { status: "ACTIVE", photoUrl: { not: null } }, orderBy: { id: "desc" }, select: { photoUrl: true } });
    if (last?.photoUrl && (await trashFile(sdb, schoolId, last.photoUrl, admin.id)).ok) out.trashed++;
  }
  return out;
}
