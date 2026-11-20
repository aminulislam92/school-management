"use server";

import { revalidatePath } from "next/cache";
import { getSchoolDb } from "@/lib/tenant";
import { docsNotSeen } from "@/server/admission/admission-docs";
import { settleAdmissionFee } from "@/server/admission/admission-fee";
import { receiptSms, tryAutoSms } from "@/server/sms/auto";
import { PHOTO_MAX_CHARS, PHOTO_PREFIX } from "@/server/admission/admission-schema";
import { assertPermission } from "@/server/auth/dal";
import { cleanImage } from "@/server/storage/images";
import { admitStudent, bdPhone, checkAdmissionForm, findGuardianByPhone, submittedValues, type AdmissionWarning } from "./admission";
import { setStudentPhoto } from "./photo";

export type AdmissionFormState = {
  errors?: Record<string, string>;
  warnings?: AdmissionWarning[];
  values?: Record<string, string | string[]>;
  created?: { studentId: number; studentCode: string; name: string; photo?: string | null };
  at?: number; // new on every result, so the form re-creates its fields
};

export async function admitStudentAction(_prev: AdmissionFormState, formData: FormData): Promise<AdmissionFormState> {
  const user = await assertPermission("student.write");
  const { school, sdb } = await getSchoolDb();
  const values = submittedValues(formData);

  const parsed = checkAdmissionForm(formData);
  if (!parsed.ok) return { errors: parsed.errors, values, at: Date.now() };

  // the photo picked in the form (made small by the browser): checked before anything is saved
  const photoUrl = String(formData.get("photo") ?? "");
  const photo = photoUrl.startsWith(PHOTO_PREFIX) && photoUrl.length <= PHOTO_MAX_CHARS ? Buffer.from(photoUrl.slice(PHOTO_PREFIX.length), "base64") : null;
  if (photoUrl && (!photo || !(await cleanImage(photo, "photo")).ok)) return { errors: { photo: "photo" }, values: { ...values, photo: "" }, at: Date.now() };

  // admitting a child chosen online (T6.11): the service checks it is still SELECTED, in this school
  const applicationId = Number(formData.get("applicationId")) || null;
  // T10.4: the originals of the class's required papers must have been seen first
  if (applicationId) {
    const missing = await docsNotSeen(sdb, applicationId);
    if (missing.length) return { errors: { form: `docsNotSeen:${missing.length}` }, values, at: Date.now() };
  }
  const result = await admitStudent(sdb, school.id, parsed.data, user.id, { acceptWarnings: formData.get("acceptWarnings") === "on", applicationId });
  if (!result.ok) return { errors: result.errors, warnings: result.warnings, values, at: Date.now() };

  // T10.3: the admission fee paid online becomes the student's invoices and receipt (and its SMS)
  if (applicationId) {
    const fee = await settleAdmissionFee(sdb, school.id, applicationId, user.id);
    if (fee.ok && fee.paymentId) await tryAutoSms(() => receiptSms(sdb, school, fee.paymentId!));
  }
  // replaces the application's photo, if the office picked another
  const saved = photo ? (await setStudentPhoto(sdb, school.id, result.studentId, photo, user.id)).ok : false;
  revalidatePath("/admin/students");
  if (applicationId) revalidatePath("/admin/admission", "layout");
  return { created: { studentId: result.studentId, studentCode: result.studentCode, name: parsed.data.student.nameBn, photo: saved ? photoUrl : null }, at: Date.now() };
}

export type GuardianLookup =
  | { found: false; badPhone?: boolean }
  | { found: true; name: string; nid: string | null; occupation: string | null; children: { nameBn: string; studentCode: string }[] };

/** "Search" next to a guardian's phone: is this guardian already in the school (a brother's or sister's guardian)? */
export async function lookupGuardianAction(rawPhone: string): Promise<GuardianLookup> {
  await assertPermission("student.write");
  const phone = bdPhone.safeParse(rawPhone);
  if (!phone.success) return { found: false, badPhone: true };
  const { sdb } = await getSchoolDb();
  const g = await findGuardianByPhone(sdb, phone.data);
  if (!g) return { found: false };
  return { found: true, name: g.name, nid: g.nid, occupation: g.occupation, children: g.children.map((c) => ({ nameBn: c.nameBn, studentCode: c.studentCode })) };
}
