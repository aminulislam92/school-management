"use server";

// Certificates given from a student's profile (T13.4: the testimonial; T13.5: the studying and
// character certificates). certificate.print and the
// plan's certificates module; the student is this school's (loaded through sdb). After saving,
// the profile lists it with its print link.
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { toDhakaYmd } from "@/lib/dates";
import { getSchoolDb } from "@/lib/tenant";
import { assertPermission, requireFeature } from "@/server/auth/dal";
import { issueAttestation } from "./attestation";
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
