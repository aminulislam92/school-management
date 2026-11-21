// Development only (T13.8): a test school's register gets something to look at — studying and
// character certificates for a few students studying now, a service and an experience
// certificate for a few staff with a joining date, one cancelled with a reason. Through the
// usual services (numbers, audit, the school's own wording). A school that already has any
// certificates is left alone, so running it again adds nothing.
import "server-only";
import type { SchoolDb } from "@/server/db/school-db";
import { issueAttestation } from "@/server/certificates/attestation";
import { AttestationInput, PURPOSES } from "@/server/certificates/attestation-schema";
import { cancelCertificate } from "@/server/certificates/register";
import { issueStaffCertificate } from "@/server/certificates/staff-certificate";
import { StaffCertificateInput } from "@/server/certificates/staff-certificate-schema";

export async function fillCertificateDemo(sdb: SchoolDb, schoolId: number, actorId: number, now = new Date()) {
  if ((await sdb.certificate.count()) > 0) return { added: 0, skipped: true };
  const students = await sdb.student.findMany({ where: { status: "ACTIVE", enrollments: { some: { status: "ACTIVE", session: { isCurrent: true } } } }, orderBy: { id: "asc" }, take: 6, select: { id: true } });
  const staff = await sdb.staff.findMany({ where: { isActive: true, joiningDate: { not: null } }, orderBy: { id: "asc" }, take: 3, select: { id: true } });
  const issued: number[] = [];
  for (const [i, s] of students.entries()) {
    const input = AttestationInput.parse({ kind: i < 4 ? "STUDYING" : "CHARACTER", purpose: PURPOSES[i % PURPOSES.length], conduct: i % 2 ? "অত্যন্ত ভালো" : "" });
    const r = await issueAttestation(sdb, schoolId, s.id, input, actorId, now);
    if (r.ok) issued.push(r.id);
  }
  for (const [i, s] of staff.entries()) {
    const input = StaffCertificateInput.parse({ kind: i === 2 ? "STAFF_EXPERIENCE" : "STAFF_SERVICE", purpose: i === 0 ? "ব্যাংক ঋণ" : "", conduct: i === 1 ? "প্রশংসনীয়" : "" });
    const r = await issueStaffCertificate(sdb, schoolId, s.id, input, actorId, now);
    if (r.ok) issued.push(r.id);
  }
  // one given by mistake, cancelled (the register shows it struck through, with the reason)
  if (issued.length > 1) await cancelCertificate(sdb, schoolId, issued[1], "উদ্দেশ্য ভুল লেখা হয়েছিল, নতুন সনদ দেওয়া হবে", actorId, now);
  return { added: issued.length, skipped: false };
}
