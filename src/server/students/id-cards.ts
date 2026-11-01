// What goes on ID cards (US-3.5): one student, or a whole section, this session.
// Pictures (photo, logo, head teacher's signature) are read from storage and put into
// the card as data: URLs — the PDF browser is not allowed to fetch anything.
import "server-only";
import QRCode from "qrcode";
import { ymdOf } from "@/lib/dates";
import type { SchoolDb } from "@/server/db/school-db";
import { contentTypeFor, getFileStore } from "@/server/storage";
import { listSessions } from "./list";

/** One PDF holds at most this many cards (a big section is ~100). */
export const ID_CARD_LIMIT = 300;

async function dataUri(key: string | null | undefined): Promise<string | null> {
  if (!key) return null;
  const body = await getFileStore().get(key).catch(() => null);
  return body ? `data:${contentTypeFor(key)};base64,${body.toString("base64")}` : null;
}

export type IdCardWhich = { studentId: number } | { sectionId: number };

/**
 * @param profileUrl turns a student id into the address the QR code opens
 *   (their profile: staff who scan it land on the student; anyone else sees the login page).
 */
export async function idCardData(sdb: SchoolDb, which: IdCardWhich, profileUrl: (studentId: number) => string) {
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
          id: true, studentCode: true, nameBn: true, nameEn: true, bloodGroup: true, photoUrl: true,
          guardians: { where: { isPrimary: true }, take: 1, select: { guardian: { select: { phone: true } } } },
        },
      },
    },
  });

  // sdb limits School to this school's own row.
  const school = await sdb.school.findFirstOrThrow({
    select: { code: true, nameBn: true, nameEn: true, eiin: true, phone: true, addressLine: true, upazila: true, district: true, logoUrl: true, signatureUrl: true },
  });
  const [logo, signature] = await Promise.all([dataUri(school.logoUrl), dataUri(school.signatureUrl)]);

  const cards = [];
  for (const e of enrollments) {
    const s = e.student;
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
      guardianPhone: s.guardians[0]?.guardian.phone ?? null,
      photo: await dataUri(s.photoUrl),
      // margin 2: the white "quiet zone" a phone camera needs to find the code
      qrSvg: await QRCode.toString(profileUrl(s.id), { type: "svg", margin: 2, errorCorrectionLevel: "M" }),
    });
  }

  return {
    school: { ...school, logo, signature, address: [school.addressLine, school.upazila, school.district].filter(Boolean).join(", ") },
    cards,
  };
}

export type IdCardData = Awaited<ReturnType<typeof idCardData>>;
