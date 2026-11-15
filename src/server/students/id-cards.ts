// What goes on ID cards (US-3.5): one student, or a whole section, this session. Front: photo,
// name, class, roll, blood group, the student code as a barcode; back: date of birth, guardian,
// mobile, address, session, a QR to the profile, and where to return a found card (the school's
// name, address, phone, website).
// Pictures (photo, logo, head teacher's signature) are read from storage and put into
// the card as data: URLs — the PDF browser is not allowed to fetch anything.
import "server-only";
import { ymdOf } from "@/lib/dates";
import type { SchoolDb } from "@/server/db/school-db";
import { barcodeText, code128Svg, qrSvg } from "@/server/pdf/barcode";
import { fileDataUri as dataUri } from "@/server/storage/data-uri";
import { listSessions } from "./list";

/** One PDF holds at most this many cards (a big section is ~100). */
export const ID_CARD_LIMIT = 300;

export type IdCardWhich = { studentId: number } | { sectionId: number };

/**
 * @param profileUrl turns a student id into the address the QR code opens
 *   (their profile: staff who scan it land on the student; anyone else sees the login page).
 * @param host the school's address as the browser used it ("demo.example.com"); the back shows the
 *   school's own domain when it has one, else this
 */
export async function idCardData(sdb: SchoolDb, which: IdCardWhich, profileUrl: (studentId: number) => string, host: string) {
  const { viewingIds } = await listSessions(sdb);
  const enrollments = await sdb.enrollment.findMany({
    where: {
      sessionId: { in: viewingIds },
      status: "ACTIVE",
      student: { status: "ACTIVE" },
      ...("studentId" in which ? { studentId: which.studentId } : { sectionId: which.sectionId }),
    },
    orderBy: [{ class: { order: "asc" } }, { section: { name: "asc" } }, { roll: "asc" }],
    take: ID_CARD_LIMIT,
    select: {
      roll: true,
      session: { select: { name: true, endDate: true } },
      class: { select: { nameBn: true, nameEn: true } },
      section: { select: { name: true } },
      group: { select: { nameBn: true, nameEn: true } },
      student: {
        select: {
          id: true, studentCode: true, nameBn: true, nameEn: true, bloodGroup: true, photoUrl: true, dateOfBirth: true, presentAddress: true, permanentAddress: true,
          // the primary guardian (gets the SMS) first
          guardians: { orderBy: [{ isPrimary: "desc" }, { id: "asc" }], take: 1, select: { relation: true, relationLabel: true, guardian: { select: { name: true, phone: true } } } },
        },
      },
    },
  });

  // sdb limits School to this school's own row.
  const school = await sdb.school.findFirstOrThrow({
    select: { code: true, nameBn: true, nameEn: true, eiin: true, phone: true, addressLine: true, upazila: true, district: true, logoUrl: true, signatureUrl: true, customDomain: true },
  });
  const [logo, signature] = await Promise.all([dataUri(school.logoUrl), dataUri(school.signatureUrl)]);

  const cards = [];
  for (const e of enrollments) {
    const s = e.student;
    const g = s.guardians[0];
    cards.push({
      studentCode: s.studentCode,
      nameBn: s.nameBn,
      nameEn: s.nameEn,
      class: e.class,
      section: e.section.name,
      group: e.group,
      roll: e.roll,
      session: e.session.name,
      validUntil: ymdOf(e.session.endDate),
      bloodGroup: s.bloodGroup ? s.bloodGroup.replace("_POS", "+").replace("_NEG", "−") : null,
      dateOfBirth: ymdOf(s.dateOfBirth),
      guardian: g ? { name: g.guardian.name, phone: g.guardian.phone, relation: g.relation, relationLabel: g.relationLabel } : null,
      address: s.presentAddress?.trim() || s.permanentAddress?.trim() || null,
      photo: await dataUri(s.photoUrl),
      // the student code as a barcode (front): a scanner types it into the student / fee search
      barcodeSvg: code128Svg(barcodeText(s.studentCode), { heightMm: 7, maxWidthMm: 30 })?.svg ?? null,
      // to the profile (staff who scan it land on the student; anyone else sees the login page)
      qrSvg: qrSvg(profileUrl(s.id)),
    });
  }

  return {
    school: { ...school, logo, signature, website: school.customDomain || host.replace(/:\d+$/, ""), address: [school.addressLine, school.upazila, school.district].filter(Boolean).join(", ") },
    cards,
  };
}

export type IdCardData = Awaited<ReturnType<typeof idCardData>>;
