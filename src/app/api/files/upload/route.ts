// POST /api/files/upload — multipart form: `kind` + `file` (+ `studentId` / `staffId` for a photo, `noticeId` for a notice's PDF, `memberId` for a committee member's photo, `album`/`caption`/`takenOn` for a gallery photo, `facilityId` for a facility's picture, `videoId` for a gallery video's cover).
// logo, signature, staffPhoto: ADMIN (settings.manage / staff.manage). studentPhoto: office staff (student.write).
// noticePdf: ADMIN (notice.manage), a PDF only.
// staffDocument (T11.3): a staff member's paper (+ staffId, docKind, title): staff.manage; a photo or a PDF, private.
// homeworkFile (T15.7): a homework's PDF or picture (+ homeworkId): lessonPlan.write, the teacher's own; private.
// T18.11: or `fromStaff` = a working staff member's id: their profile photo, for siteHead / siteChair /
// siteMember only (also needs staff.manage: who may see profile photos); audited as PUBLISH_PHOTO.
// T18.7: instead of `file`, `from` = an earlier website picture of this school (a key) for a place
// that may take one (src/server/files/image-rules.ts: PICK_TARGETS) — copied and cut to this place's size.
// T18.2: a school whose files have reached its plan's storage limit uploads nothing (413 "storageFull");
// after an upload the admins' bell hears once at 80% and once at 100%.
import { getCurrentSchool, getSchoolDb } from "@/lib/tenant";
import { featureRefusal, getCurrentUser, isReadOnly } from "@/server/auth/dal";
import { can, type Permission } from "@/server/auth/permissions";
import { audit } from "@/server/audit";
import { setSchoolImage } from "@/server/school/profile";
import { MAX_UPLOAD_BYTES } from "@/server/storage/images";
import { signedFileUrl } from "@/server/storage/signed-url";
import { noteUploader } from "@/server/files/register";
import { mayUpload, storageAlert } from "@/server/files/quota";
import { setPhoto } from "@/server/students/photo";
import { setAttachment } from "@/server/notices/notices";
import { addSlide, setWebsiteImage } from "@/server/school/website";
import { setMemberPhoto } from "@/server/school/committee";
import { addPhoto, setVideoCover } from "@/server/school/gallery";
import { setFacilityImage } from "@/server/school/facilities";
import { setPopupImage } from "@/server/school/popups";
import { setExpenseVoucher } from "@/server/expenses/expenses";
import { popupTag } from "@/server/school/site-popup";
import { revalidateTag } from "next/cache";
import { parsePhotoMeta } from "@/server/school/gallery-schema";
import { uploadStaffDocument } from "@/server/staff/documents";
import { setHomeworkFile } from "@/server/lessons/homework";
import { isPickTarget, isStaffPhotoTarget } from "@/server/files/image-rules";
import { pickSource, staffPhotoSource } from "@/server/files/rework";

const KINDS = {
  logo: "settings.manage",
  signature: "settings.manage",
  studentPhoto: "student.write",
  staffPhoto: "staff.manage",
  noticePdf: "notice.manage",
  siteSlide: "settings.manage", // the public home page's pictures (T6.8): the slider's
  siteHead: "settings.manage",
  siteChair: "settings.manage", // the managing committee president's photo
  siteMember: "settings.manage", // a committee member's photo (+ memberId)
  sitePhoto: "settings.manage", // a gallery photo (+ album, caption, takenOn)
  siteFacility: "settings.manage", // a facility's picture (+ facilityId)
  sitePopup: "settings.manage", // T20.1: a website pop-up's picture (+ popupId)
  siteVideo: "settings.manage", // T26.3: a gallery video's cover picture (+ videoId)
  expenseVoucher: "expense.manage", // T21.4: an expense's bill, a picture or PDF (+ expenseId): private
  staffDocument: "staff.manage", // a staff member's paper (+ staffId, docKind, title): private
  homeworkFile: "lessonPlan.write", // T15.7: homework's PDF or picture (+ homeworkId): private; a teacher only their own
} satisfies Record<string, Permission>;
type Kind = keyof typeof KINDS;

const fail = (error: string, status: number) => Response.json({ ok: false, error }, { status });

export async function POST(request: Request) {
  // Only our own pages may upload (extra guard on top of the SameSite cookie).
  const origin = request.headers.get("origin");
  if (origin && new URL(origin).host !== request.headers.get("host")) return fail("forbidden", 403);

  const school = await getCurrentSchool();
  if (!school) return fail("notFound", 404);
  const user = await getCurrentUser(); // also checks the user belongs to this school and it's ACTIVE
  if (!user || user.mustChangePassword) return fail("login", 401);
  // View-only school (subscription SUSPENDED): nothing new is saved (T6.2). 423 Locked.
  if (await isReadOnly(user)) return fail("readOnly", 423);

  // Refuse big bodies before reading them into memory.
  if (Number(request.headers.get("content-length") ?? 0) > MAX_UPLOAD_BYTES + 64 * 1024) return fail("tooBig", 413);

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return fail("badRequest", 400);
  }
  const kind = String(form.get("kind") ?? "");
  if (!Object.hasOwn(KINDS, kind)) return fail("badRequest", 400);
  if (!can(user.roles, KINDS[kind as Kind])) return fail("forbidden", 403);
  // T18.2: the plan's storage is full (the trash counts until it is purged). The stored size is known
  // only after a picture is shrunk, so the last upload before the limit may pass it by a little.
  if (!(await mayUpload((await getSchoolDb()).sdb))) return fail("storageFull", 413);

  let upload: Buffer;
  let fromStaff: { id: number; name: string } | null = null;
  const from = String(form.get("from") ?? "");
  const staffId = Number(form.get("fromStaff") ?? 0);
  if (staffId) {
    // T18.11: a staff member's profile photo, copied to the head's / president's / a member's place (the profile keeps its own)
    if (!isStaffPhotoTarget(kind)) return fail("badRequest", 400);
    if (!can(user.roles, "staff.manage")) return fail("forbidden", 403);
    if (!Number.isInteger(staffId) || staffId <= 0) return fail("badRequest", 400);
    const picked = await staffPhotoSource((await getSchoolDb()).sdb, school.id, staffId, kind);
    if (!picked.ok) return fail(picked.error, picked.error === "notAllowed" ? 403 : 404);
    upload = picked.body;
    fromStaff = picked.staff;
  } else if (from) {
    // T18.7: an earlier website picture, read from the storage (only a website place, only a website picture)
    if (!isPickTarget(kind)) return fail("badRequest", 400);
    const picked = await pickSource((await getSchoolDb()).sdb, school.id, from, kind);
    if (!picked.ok) return fail(picked.error, picked.error === "notAllowed" ? 403 : 404);
    upload = picked.body;
  } else {
    const file = form.get("file");
    if (!(file instanceof File) || file.size === 0) return fail("noFile", 400);
    if (file.size > MAX_UPLOAD_BYTES) return fail("tooBig", 413);
    upload = Buffer.from(await file.arrayBuffer());
  }

  let result;
  if (kind === "homeworkFile") {
    const off = await featureRefusal(user, "lessonplan"); // the school's plan (T6.6)
    if (off) return off;
    const id = Number(form.get("homeworkId"));
    if (!Number.isInteger(id) || id <= 0) return fail("badRequest", 400);
    const { sdb } = await getSchoolDb();
    result = await setHomeworkFile(sdb, school.id, user, id, upload);
  } else if (kind === "noticePdf") {
    const id = Number(form.get("noticeId"));
    if (!Number.isInteger(id) || id <= 0) return fail("badRequest", 400);
    const { sdb } = await getSchoolDb();
    result = await setAttachment(sdb, school.id, id, upload, user.id);
  } else if (kind === "studentPhoto" || kind === "staffPhoto") {
    const owner = kind === "staffPhoto" ? "staff" : "student";
    const id = Number(form.get(owner === "staff" ? "staffId" : "studentId"));
    if (!Number.isInteger(id) || id <= 0) return fail("badRequest", 400);
    const { sdb } = await getSchoolDb();
    result = await setPhoto(sdb, school.id, owner, id, upload, user.id);
  } else if (kind === "staffDocument") {
    const id = Number(form.get("staffId"));
    if (!Number.isInteger(id) || id <= 0) return fail("badRequest", 400);
    const { sdb } = await getSchoolDb();
    result = await uploadStaffDocument(sdb, school.id, id, String(form.get("docKind") ?? ""), String(form.get("title") ?? ""), upload, user.id);
  } else if (kind === "expenseVoucher") {
    const off = await featureRefusal(user, "fees"); // the school's plan (T6.6)
    if (off) return off;
    const id = Number(form.get("expenseId"));
    if (!Number.isInteger(id) || id <= 0) return fail("badRequest", 400);
    const { sdb } = await getSchoolDb();
    result = await setExpenseVoucher(sdb, school.id, id, upload, user.id);
  } else if (kind === "sitePopup") {
    const id = Number(form.get("popupId"));
    if (!Number.isInteger(id) || id <= 0) return fail("badRequest", 400);
    const { sdb } = await getSchoolDb();
    result = await setPopupImage(sdb, school.id, id, upload, user.id);
    if (result.ok) revalidateTag(popupTag(school.id), { expire: 0 }); // the website's cached pop-ups show the new picture
  } else if (kind === "siteVideo") {
    const id = Number(form.get("videoId"));
    if (!Number.isInteger(id) || id <= 0) return fail("badRequest", 400);
    const { sdb } = await getSchoolDb();
    result = await setVideoCover(sdb, school.id, id, upload, user.id);
  } else if (kind === "siteFacility") {
    const id = Number(form.get("facilityId"));
    if (!Number.isInteger(id) || id <= 0) return fail("badRequest", 400);
    const { sdb } = await getSchoolDb();
    result = await setFacilityImage(sdb, school.id, id, upload, user.id);
  } else if (kind === "sitePhoto") {
    const meta = parsePhotoMeta(form);
    if (!meta.success) return fail("badRequest", 400);
    const { sdb } = await getSchoolDb();
    result = await addPhoto(sdb, school.id, upload, meta.data, user.id);
  } else if (kind === "siteMember") {
    const id = Number(form.get("memberId"));
    if (!Number.isInteger(id) || id <= 0) return fail("badRequest", 400);
    const { sdb } = await getSchoolDb();
    result = await setMemberPhoto(sdb, school.id, id, upload, user.id);
  } else if (kind === "siteSlide") {
    const { sdb } = await getSchoolDb();
    result = await addSlide(sdb, school.id, upload, user.id);
  } else if (kind === "siteHead" || kind === "siteChair") {
    const { sdb } = await getSchoolDb();
    result = await setWebsiteImage(sdb, school.id, kind === "siteHead" ? "head" : "chair", upload, user.id);
  } else {
    result = await setSchoolImage(school.id, kind as "logo" | "signature", upload, user.id);
  }
  if (!result.ok) return fail(result.error, "error" in result && result.error === "notFound" ? 404 : 400);
  // T18.11: a profile photo made public — who put whose photo where, on the audit log
  if (fromStaff) {
    await audit((await getSchoolDb()).sdb, { schoolId: school.id, userId: user.id, action: "PUBLISH_PHOTO", entity: "Staff", entityId: fromStaff.id, after: { staff: fromStaff.name, place: kind, key: result.key } });
  }
  // T18.1: who uploaded it, on the file register (a gallery photo's thumbnail too)
  await noteUploader([result.key, ...(kind === "sitePhoto" ? [result.key.replace("/site-gallery-", "/site-thumb-")] : [])], user.id);
  // T18.2: crossed 80% / 100%? The admins hear once (a failure here never fails the upload).
  await storageAlert((await getSchoolDb()).sdb, school.id).catch((e) => console.warn("[storage] alert failed", e));
  // The logo and the home page's pictures are public; the others need a signed address.
  const isPublic = kind === "logo" || kind.startsWith("site");
  return Response.json({ ok: true, url: isPublic ? `/api/files/${result.key}` : signedFileUrl(result.key) });
}
