// Loading a result list for the page, the PDF and the Excel file (T4.11). Who may see it is
// decided by batchDetail (the admin; a class teacher for their own section only).
import "server-only";
import type { SchoolDb } from "@/server/db/school-db";
import { fileDataUri } from "@/server/storage/data-uri";
import { isVisible } from "./publish-time";
import { batchDetail, type Reviewer } from "./review";
import { failedList, meritAllList, meritList, tabulation, type SheetKind, SHEET_KINDS } from "./sheets";

export const sheetKindOf = (v: string | null | undefined): SheetKind => (SHEET_KINDS as readonly string[]).includes(v ?? "") ? (v as SheetKind) : "tabulation";

export async function sheetData(sdb: SchoolDb, user: Reviewer, batchId: number, sectionId: number | undefined, now: Date, { withLogo = false } = {}) {
  const d = await batchDetail(sdb, user, batchId, sectionId);
  if (!d) return null;
  const school = await sdb.school.findFirstOrThrow({ select: { nameBn: true, nameEn: true, eiin: true, addressLine: true, upazila: true, district: true, logoUrl: true, signatureUrl: true } });
  return {
    d,
    school: {
      nameBn: school.nameBn, nameEn: school.nameEn, eiin: school.eiin,
      address: [school.addressLine, school.upazila, school.district].filter(Boolean).join(", "),
      logo: withLogo ? await fileDataUri(school.logoUrl) : null,
      signature: withLogo ? await fileDataUri(school.signatureUrl) : null,
    },
    section: d.shownSection ? (d.sections.find((s) => s.id === d.shownSection)?.name ?? null) : null,
    draft: !isVisible(d.batch, now),
    tabulation: tabulation(d.results),
    merit: meritList(d.results),
    failed: failedList(d.results),
    meritAll: meritAllList(d.results),
  };
}
export type SheetData = NonNullable<Awaited<ReturnType<typeof sheetData>>>;
