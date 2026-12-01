// Lending (T16.5), through `sdb`; the caller checks library.manage. The desk reads one code at a
// time — a library card's number, a Student ID (the ID card's barcode or QR), or a copy's
// accession number — and either picks the member, lends a book to the member picked, or opens a
// book that is out for return. A book goes out only on a working card, to a member, within the
// limit; a late book stops it (or only warns, as the school says). It comes back at any time —
// card expired or member gone — and a late one's fine goes on the student's bill or into the
// staff member's dues, unless an admin waives it with a reason (logged).
import "server-only";
import { toBanglaDigits, toEnglishDigits } from "@/lib/bangla";
import { dateOnly } from "@/lib/dates";
import { audit } from "@/server/audit";
import type { SchoolDb } from "@/server/db/school-db";
import { readScan } from "@/server/scanner/scan-rules";
import { borrowLimit, cardState, dueDateFor, fineFor, lateDaysOn, lendCheck, type LendRefusal } from "@/server/services/library";
import { activeCard, type Holder, holderTerm } from "./cards";
import { type Charged, chargeLibrary } from "./charges";
import { getLibrarySettings } from "./settings";

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };
const ymd = (d: Date) => d.toISOString().slice(0, 10);
const whereHolder = (h: Holder) => ("studentId" in h ? { studentId: h.studentId } : { staffId: h.staffId });

/** A member in a link: "student:12" / "staff:3". */
export const memberParam = (h: Holder) => ("studentId" in h ? `student:${h.studentId}` : `staff:${h.staffId}`);
export function parseMember(raw: string | null | undefined): Holder | null {
  const [kind, id] = String(raw ?? "").split(":");
  const n = Number(id);
  if (!Number.isInteger(n) || n <= 0) return null;
  return kind === "student" ? { studentId: n } : kind === "staff" ? { staffId: n } : null;
}

export type DeskCode =
  | { kind: "member"; holder: Holder; scannedCard: { number: string; status: string } | null }
  | { kind: "copy"; copyId: number; status: string };

/** What a scanned or typed code is here: a card (its holder), a student, or a copy. */
export async function readDeskCode(sdb: SchoolDb, raw: string): Promise<DeskCode | null> {
  const code = toEnglishDigits(raw.trim()).slice(0, 200);
  if (!code) return null;
  const card = /^LIB-\d{4}-\d{1,6}$/i.test(code) ? await sdb.libraryCard.findFirst({ where: { number: code.toUpperCase() }, select: { number: true, status: true, studentId: true, staffId: true } }) : null;
  if (card) {
    const holder: Holder | null = card.studentId ? { studentId: card.studentId } : card.staffId ? { staffId: card.staffId } : null;
    if (holder) return { kind: "member", holder, scannedCard: { number: card.number, status: card.status } };
  }
  const t = readScan(code);
  if (t.kind === "studentCode" || t.kind === "studentId") {
    const s = await sdb.student.findFirst({ where: t.kind === "studentCode" ? { studentCode: t.code } : { id: t.id }, select: { id: true } });
    if (s) return { kind: "member", holder: { studentId: s.id }, scannedCard: null };
  }
  const copy = await sdb.bookCopy.findFirst({ where: { accessionNo: code }, select: { id: true, status: true } });
  if (copy) return { kind: "copy", copyId: copy.id, status: copy.status };
  return null;
}

/** The member at the desk: their card today, the books they have (late ones marked), the limit. */
export async function memberDesk(sdb: SchoolDb, h: Holder, today: string) {
  const [card, term, settings, loans] = await Promise.all([
    activeCard(sdb, h),
    holderTerm(sdb, h),
    getLibrarySettings(sdb),
    sdb.bookLoan.findMany({
      where: { ...whereHolder(h), returnedOn: null },
      orderBy: { dueOn: "asc" },
      select: { id: true, issuedOn: true, dueOn: true, copy: { select: { id: true, accessionNo: true, book: { select: { title: true, author: true } } } } },
    }),
  ]);
  const classId = "studentId" in h ? (await sdb.enrollment.findFirst({ where: { studentId: h.studentId, status: "ACTIVE", session: { isCurrent: true } }, select: { classId: true } }))?.classId ?? null : null;
  const limit = "studentId" in h ? borrowLimit(settings, { kind: "student", classId }) : borrowLimit(settings, { kind: "staff" });
  return {
    member: !!term,
    card: card ? { id: card.id, number: card.number, expiresOn: ymd(card.expiresOn), state: cardState({ status: card.status, expiresOn: ymd(card.expiresOn) }, today) } : null,
    loans: loans.map((l) => ({ ...l, issuedOn: ymd(l.issuedOn), dueOn: ymd(l.dueOn), late: lateDaysOn(ymd(l.dueOn), today) })),
    limit,
    loanDays: "studentId" in h ? settings.studentLoanDays : settings.staffLoanDays,
  };
}

/** Lend a copy on the member's card. Refusals say why (all of them, in the order to fix). */
export async function lendBook(sdb: SchoolDb, schoolId: number, actorId: number, h: Holder, copyId: number, today: string): Promise<{ ok: true; loanId: number; dueOn: string; warnings: "overdue"[] } | { ok: false; reasons: LendRefusal[] }> {
  const desk = await memberDesk(sdb, h, today);
  const settings = await getLibrarySettings(sdb);
  const copy = await sdb.bookCopy.findFirst({ where: { id: copyId }, select: { id: true, status: true, accessionNo: true, book: { select: { isActive: true, title: true } } } });
  const check = lendCheck({
    cardState: desk.card?.state ?? "NONE", member: desk.member, copyStatus: copy?.status ?? "MISSING", bookActive: copy?.book.isActive ?? false,
    out: desk.loans.length, limit: desk.limit, late: desk.loans.filter((l) => l.late > 0).length, overdueBlocks: settings.overdueBlocks,
  });
  if (!check.ok) return check;
  const dueOn = dueDateFor(today, desk.loanDays);
  const loanId = await sdb.$transaction(async (tx) => {
    const took = await tx.bookCopy.updateMany({ where: { id: copyId, status: "AVAILABLE" }, data: { status: "ON_LOAN" } }); // two desks at once: one wins
    if (took.count !== 1) return null;
    const l = await tx.bookLoan.create({ data: { schoolId, copyId, cardId: desk.card!.id, ...whereHolder(h), issuedOn: dateOnly(today), dueOn: dateOnly(dueOn), issuedById: actorId }, select: { id: true } });
    return l.id;
  });
  if (!loanId) return { ok: false, reasons: ["notAvailable"] };
  return { ok: true, loanId, dueOn, warnings: check.warnings };
}

/** The open loan of a copy, for the return screen: who has it, since when, how late, the fine today. */
export async function returnView(sdb: SchoolDb, copyId: number, today: string) {
  const l = await sdb.bookLoan.findFirst({
    where: { copyId, returnedOn: null },
    select: {
      id: true, issuedOn: true, dueOn: true, studentId: true, staffId: true,
      card: { select: { number: true } },
      copy: { select: { accessionNo: true, book: { select: { title: true } } } },
      student: { select: { studentCode: true, nameBn: true, nameEn: true } },
      staff: { select: { nameBn: true, nameEn: true, designation: true } },
    },
  });
  if (!l) return null;
  const settings = await getLibrarySettings(sdb);
  const late = lateDaysOn(ymd(l.dueOn), today);
  return { ...l, issuedOn: ymd(l.issuedOn), dueOn: ymd(l.dueOn), late, fine: fineFor(late, l.studentId ? settings.finePerDay : settings.staffFinePerDay) };
}

/**
 * Take a book back (any time). A late one's fine: charged, or waived by `waive` (an admin; a
 * reason needed; logged). The copy is on the shelf again.
 */
export async function returnBook(sdb: SchoolDb, schoolId: number, actorId: number, loanId: number, today: string, waive: { reason: string } | null = null): Promise<Result<{ late: number; fine: string; charged: Charged | "waived" }>> {
  const l = await sdb.bookLoan.findFirst({
    where: { id: loanId },
    select: { id: true, copyId: true, dueOn: true, returnedOn: true, studentId: true, staffId: true, copy: { select: { accessionNo: true } }, student: { select: { studentCode: true } }, staff: { select: { nameEn: true } } },
  });
  if (!l) return { ok: false, error: "notFound" };
  if (l.returnedOn) return { ok: false, error: "returned" };
  if (waive && !waive.reason.trim()) return { ok: false, error: "reason" };
  const settings = await getLibrarySettings(sdb);
  const late = lateDaysOn(ymd(l.dueOn), today);
  const fine = fineFor(late, l.studentId ? settings.finePerDay : settings.staffFinePerDay);
  const holder: Holder | null = l.studentId ? { studentId: l.studentId } : l.staffId ? { staffId: l.staffId } : null;
  return sdb.$transaction(async (tx) => {
    const took = await tx.bookLoan.updateMany({ where: { id: loanId, returnedOn: null }, data: { returnedOn: dateOnly(today), returnedById: actorId, lateDays: late, fineAmount: fine } });
    if (took.count !== 1) return { ok: false as const, error: "returned" };
    await tx.bookCopy.updateMany({ where: { id: l.copyId, status: "ON_LOAN" }, data: { status: "AVAILABLE" } });
    if (fine === "0.00" || !holder) return { ok: true as const, late, fine, charged: "none" as const };
    if (waive) {
      await tx.bookLoan.update({ where: { id: loanId }, data: { fineWaived: true, waiveReason: waive.reason.trim().slice(0, 200) } });
      await audit(tx, { schoolId, userId: actorId, action: "WAIVE", entity: "BookLoan", entityId: loanId, after: { book: l.copy.accessionNo, who: l.student?.studentCode ?? l.staff?.nameEn ?? null, lateDays: late, fine, reason: waive.reason.trim() } });
      return { ok: true as const, late, fine, charged: "waived" as const };
    }
    const label = l.student?.studentCode ?? l.staff?.nameEn ?? "";
    const r = await chargeLibrary(tx, schoolId, actorId, holder, { kind: "FINE", description: `দেরিতে বই ফেরতের জরিমানা — ${l.copy.accessionNo} (${toBanglaDigits(late)} দিন)`, amount: fine, label, loanId }, today);
    if (r.invoiceId) await tx.bookLoan.update({ where: { id: loanId }, data: { fineInvoiceId: r.invoiceId } });
    return { ok: true as const, late, fine, charged: r.charged };
  });
}

/** How many books are out and late now (the dashboard). */
export async function libraryCounts(sdb: SchoolDb, today: string) {
  const [out, late] = await Promise.all([
    sdb.bookLoan.count({ where: { returnedOn: null } }),
    sdb.bookLoan.count({ where: { returnedOn: null, dueOn: { lt: dateOnly(today) } } }),
  ]);
  return { out, late };
}
