// Library cards to print (T16.4): one card, or the ACTIVE cards of a section, a class or all staff
// (optionally only those not printed since they were given or renewed), with what goes on them:
// the school, the holder's photo (inside the PDF), name, class / designation, number, end,
// barcode and QR (both hold the card number, which the lending desk scans). Printing marks them
// printed. Always `sdb`; the caller checks library.manage.
import "server-only";
import { code128Svg, qrSvg } from "@/server/pdf/barcode";
import type { SchoolDb } from "@/server/db/school-db";
import { fileDataUri } from "@/server/storage/data-uri";
import type { Scope } from "./cards";

export type PrintWhich = { cardId: number } | Scope;

const posInt = (v: string | null | undefined) => {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : null;
};

/** The print link's `card` / `scope` ("section:12" | "class:3" | "staff") → which cards; a card id wins. */
export function printWhich(card: string | null, scope: string | null): PrintWhich | null {
  const id = posInt(card);
  if (id) return { cardId: id };
  const [kind, raw] = (scope ?? "").split(":");
  if (kind === "staff") return { staff: true };
  const n = posInt(raw);
  if (!n) return null;
  return kind === "section" ? { sectionId: n } : kind === "class" ? { classId: n } : null;
}

const select = {
  id: true, number: true, expiresOn: true, issuedOn: true, renewedOn: true, printedAt: true, replaces: { select: { number: true } },
  student: {
    select: {
      studentCode: true, nameBn: true, nameEn: true, photoUrl: true,
      enrollments: { where: { status: "ACTIVE" as const, session: { isCurrent: true } }, take: 1, select: { roll: true, section: { select: { name: true, class: { select: { nameBn: true, nameEn: true, order: true } } } } } },
    },
  },
  staff: { select: { nameBn: true, nameEn: true, designation: true, photoUrl: true } },
} as const;

export async function libraryCardsToPrint(sdb: SchoolDb, which: PrintWhich, onlyNew: boolean) {
  const where =
    "cardId" in which
      ? { id: which.cardId }
      : "staff" in which
        ? { staffId: { not: null }, staff: { isActive: true } }
        : { student: { status: "ACTIVE" as const, enrollments: { some: { status: "ACTIVE" as const, session: { isCurrent: true }, ...("sectionId" in which ? { sectionId: which.sectionId } : { classId: which.classId }) } } } };
  const rows = await sdb.libraryCard.findMany({ where: { ...where, status: "ACTIVE", ...(onlyNew ? { printedAt: null } : {}) }, orderBy: { id: "asc" }, select });
  const school = await sdb.school.findFirstOrThrow({ select: { nameBn: true, nameEn: true, eiin: true, logoUrl: true, addressLine: true, upazila: true, district: true } });
  const cards = await Promise.all(
    rows.map(async (c) => {
      const e = c.student?.enrollments[0];
      return {
        id: c.id,
        number: c.number,
        expiresOn: c.expiresOn.toISOString().slice(0, 10),
        replacement: !!c.replaces, // "a new copy": it took a lost card's place
        reprint: !!c.printedAt,
        kind: c.student ? ("student" as const) : ("staff" as const),
        nameBn: c.student?.nameBn ?? c.staff?.nameBn ?? null,
        nameEn: c.student?.nameEn ?? c.staff?.nameEn ?? "",
        code: c.student?.studentCode ?? null,
        className: e ? { bn: e.section.class.nameBn, en: e.section.class.nameEn } : null,
        section: e?.section.name ?? null,
        roll: e?.roll ?? null,
        order: [e?.section.class.order ?? 999, e?.section.name ?? "", e?.roll ?? 0] as const,
        designation: c.staff?.designation ?? null,
        photo: await fileDataUri(c.student?.photoUrl ?? c.staff?.photoUrl),
        barcodeSvg: code128Svg(c.number, { heightMm: 6.5, maxWidthMm: 44 })?.svg ?? null,
        qrSvg: qrSvg(c.number),
      };
    }),
  );
  // by class, section and roll; staff after, by name
  cards.sort((a, b) => a.order[0] - b.order[0] || a.order[1].localeCompare(b.order[1]) || a.order[2] - b.order[2] || a.nameEn.localeCompare(b.nameEn));
  return {
    school: { nameBn: school.nameBn, nameEn: school.nameEn, eiin: school.eiin, address: [school.addressLine, school.upazila, school.district].filter(Boolean).join(", "), logo: await fileDataUri(school.logoUrl) },
    cards,
  };
}
export type LibraryCardPrint = Awaited<ReturnType<typeof libraryCardsToPrint>>;

/** Printed now: the next "only new" print leaves them out. */
export const markPrinted = (sdb: SchoolDb, ids: readonly number[], now = new Date()) =>
  ids.length ? sdb.libraryCard.updateMany({ where: { id: { in: [...ids] } }, data: { printedAt: now } }) : Promise.resolve({ count: 0 });
