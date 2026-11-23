// What goes on a teacher's or staff member's ID card: one person, or everyone active (teachers,
// other staff, or both). Front: photo, name in both languages, designation, the card number, a
// teacher's main subject, blood group, joining date, the head's signature, the day it was
// printed; back: date of birth, mobile, emergency contact, present address, a QR to their profile
// (staff who scan it land on the person; anyone else sees the login page), and where to return a
// found card. Never the NID, TIN or bank details. Pictures go in as data: URLs (the PDF browser
// fetches nothing). Always `sdb`: another school's staff gives no card.
import "server-only";
import { ymdOf } from "@/lib/dates";
import type { SchoolDb } from "@/server/db/school-db";
import { barcodeText, code128Svg, qrSvg } from "@/server/pdf/barcode";
import { fileDataUri as dataUri } from "@/server/storage/data-uri";

/** One PDF holds at most this many cards. */
export const STAFF_ID_CARD_LIMIT = 300;

export type StaffIdCardWhich = { staffId: number } | { category: "TEACHER" | "STAFF" | "ALL" };

/** "ST-0012": the card's number — the staff row's own id, the same for as long as they work here. */
export const staffCardNo = (id: number) => `ST-${String(id).padStart(4, "0")}`;

export async function staffIdCardData(sdb: SchoolDb, which: StaffIdCardWhich, profileUrl: (staffId: number) => string, host: string) {
  const rows = await sdb.staff.findMany({
    where: "staffId" in which ? { id: which.staffId, isActive: true } : { isActive: true, ...(which.category === "ALL" ? {} : { category: which.category }) },
    orderBy: [{ joiningDate: "asc" }, { id: "asc" }],
    take: STAFF_ID_CARD_LIMIT,
    select: {
      id: true, nameBn: true, nameEn: true, designation: true, category: true, phone: true, photoUrl: true, bloodGroup: true, joiningDate: true, dateOfBirth: true,
      indexNo: true, emergencyName: true, emergencyRelation: true, emergencyPhone: true, presentAddress: true, permanentAddress: true,
      mainSubject: { select: { nameBn: true, nameEn: true } }, siteOrder: true,
    },
  });
  // teachers first, then in the website's order (the head 1, …; no number after them), then by joining (the query)
  const rank = (x: (typeof rows)[number]) => [x.category === "TEACHER" ? 0 : 1, x.siteOrder || 1e9] as const;
  rows.sort((a, b) => rank(a)[0] - rank(b)[0] || rank(a)[1] - rank(b)[1]);

  const school = await sdb.school.findFirstOrThrow({
    select: { code: true, nameBn: true, nameEn: true, eiin: true, phone: true, addressLine: true, upazila: true, district: true, logoUrl: true, signatureUrl: true, customDomain: true },
  });
  const [logo, signature] = await Promise.all([dataUri(school.logoUrl), dataUri(school.signatureUrl)]);

  const cards = [];
  for (const s of rows) {
    const cardNo = staffCardNo(s.id);
    cards.push({
      cardNo,
      nameBn: s.nameBn,
      nameEn: s.nameEn,
      designation: s.designation,
      teacher: s.category === "TEACHER",
      indexNo: s.indexNo,
      mainSubject: s.category === "TEACHER" ? s.mainSubject : null,
      bloodGroup: s.bloodGroup ? s.bloodGroup.replace("_POS", "+").replace("_NEG", "−") : null,
      joiningDate: s.joiningDate ? ymdOf(s.joiningDate) : null,
      dateOfBirth: s.dateOfBirth ? ymdOf(s.dateOfBirth) : null,
      phone: s.phone,
      emergency: s.emergencyName && s.emergencyPhone ? { name: s.emergencyName, relation: s.emergencyRelation, phone: s.emergencyPhone } : null,
      address: s.presentAddress?.trim() || s.permanentAddress?.trim() || null,
      photo: await dataUri(s.photoUrl),
      // the card number as a barcode (front), for a scanner at the gate or the office
      barcodeSvg: code128Svg(barcodeText(cardNo), { heightMm: 7, maxWidthMm: 30 })?.svg ?? null,
      qrSvg: qrSvg(profileUrl(s.id)),
    });
  }

  return {
    school: { ...school, logo, signature, website: school.customDomain || host.replace(/:\d+$/, ""), address: [school.addressLine, school.upazila, school.district].filter(Boolean).join(", ") },
    cards,
  };
}

export type StaffIdCardData = Awaited<ReturnType<typeof staffIdCardData>>;
