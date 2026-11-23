"use server";

// Certificates given from a student's profile (T13.4: the testimonial; T13.5: the studying and
// character certificates; T13.6: a staff member's experience/service certificate, from their
// profile under staff.manage). certificate.print and the
// plan's certificates module; the student is this school's (loaded through sdb). After saving,
// the profile lists it with its print link.
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { toDhakaYmd } from "@/lib/dates";
import { getSchoolDb } from "@/lib/tenant";
import { assertPermission, requireFeature } from "@/server/auth/dal";
import { issueAttestation } from "./attestation";
import { cancelCertificate } from "./register";
import { issueStaffCertificate } from "./staff-certificate";
import { StaffCertificateInput, staffCertificateValues } from "./staff-certificate-schema";
import { AttestationInput, attestationValues } from "./attestation-schema";
import { issueTestimonial } from "./testimonial";
import { testimonialInput, testimonialValues } from "./testimonial-schema";

export type CertificateFormState = { errors?: Record<string, string>; values?: Record<string, string>; at?: number };

/** Bound on the page: issueTestimonialAction.bind(null, studentId). */
export async function issueTestimonialAction(studentId: number, _prev: CertificateFormState, formData: FormData): Promise<CertificateFormState> {
  const user = await assertPermission("certificate.print");
  await requireFeature("certificates");
  const values = testimonialValues(formData);
  const parsed = testimonialInput(Number(toDhakaYmd(new Date()).slice(0, 4))).safeParse(values);
  if (!parsed.success) {
    const errors: Record<string, string> = {};
    for (const i of parsed.error.issues) errors[String(i.path[0] ?? "form")] ??= i.message;
    return { errors, values, at: Date.now() };
  }
  const { school, sdb } = await getSchoolDb();
  const r = await issueTestimonial(sdb, school.id, studentId, parsed.data, user.id);
  if (!r.ok) return { errors: { form: r.error }, values, at: Date.now() };
  revalidatePath(`/admin/students/${studentId}`);
  redirect(`/admin/students/${studentId}?saved=certificate`);
}

/** The studying or the character certificate. Bound on the page: issueAttestationAction.bind(null, studentId). */
export async function issueAttestationAction(studentId: number, _prev: CertificateFormState, formData: FormData): Promise<CertificateFormState> {
  const user = await assertPermission("certificate.print");
  await requireFeature("certificates");
  const values = attestationValues(formData);
  const parsed = AttestationInput.safeParse(values);
  if (!parsed.success) {
    const errors: Record<string, string> = {};
    for (const i of parsed.error.issues) errors[String(i.path[0] ?? "form")] ??= i.message;
    return { errors, values, at: Date.now() };
  }
  const { school, sdb } = await getSchoolDb();
  const r = await issueAttestation(sdb, school.id, studentId, parsed.data, user.id);
  if (!r.ok) return { errors: { form: r.error }, values, at: Date.now() };
  revalidatePath(`/admin/students/${studentId}`);
  redirect(`/admin/students/${studentId}?saved=certificate`);
}

/** A staff member's experience or service certificate (T13.6). Bound on the page: issueStaffCertificateAction.bind(null, staffId). */
export async function issueStaffCertificateAction(staffId: number, _prev: CertificateFormState, formData: FormData): Promise<CertificateFormState> {
  const user = await assertPermission("staff.manage"); // the staff record is the office head's (like the PDS)
  await requireFeature("certificates");
  const values = staffCertificateValues(formData);
  const parsed = StaffCertificateInput.safeParse(values);
  if (!parsed.success) {
    const errors: Record<string, string> = {};
    for (const i of parsed.error.issues) errors[String(i.path[0] ?? "form")] ??= i.message;
    return { errors, values, at: Date.now() };
  }
  const { school, sdb } = await getSchoolDb();
  const r = await issueStaffCertificate(sdb, school.id, staffId, parsed.data, user.id);
  if (!r.ok) return { errors: { [r.error === "until" || r.error === "untilNeeded" ? "until" : "form"]: r.error }, values, at: Date.now() };
  revalidatePath(`/admin/staff/${staffId}/certificate`);
  redirect(`/admin/staff/${staffId}/certificate?saved=1`);
}

/** T13.8: cancel a wrong certificate from the register, with a reason (never deleted). Bound: cancelCertificateAction.bind(null, id). */
export async function cancelCertificateAction(id: number, _prev: CertificateFormState, formData: FormData): Promise<CertificateFormState & { ok?: boolean }> {
  const user = await assertPermission("certificate.cancel");
  await requireFeature("certificates");
  const values = { reason: String(formData.get("reason") ?? "") };
  const { school, sdb } = await getSchoolDb();
  const r = await cancelCertificate(sdb, school.id, id, values.reason, user.id);
  if (!r.ok) return { errors: { [r.error === "reason" ? "reason" : "form"]: r.error }, values, at: Date.now() };
  revalidatePath("/admin/certificates");
  return { ok: true, at: Date.now() };
}
