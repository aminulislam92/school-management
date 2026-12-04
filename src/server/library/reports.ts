// The library's reports (T16.7), always through `sdb`; the caller checks library.manage (and
// report.finance for the dues). Each returns plain rows — names, dates as YYYY-MM-DD, money as
// "12.50" — which the page shows and src/server/export/library.ts turns into Excel / PDF.
// No NID, no phone, no address: who (name, Student ID and class, or designation) and the books.
import "server-only";
import { ymdOf } from "@/lib/dates";
import type { SchoolDb } from "@/server/db/school-db";
import { fromPaisa, toPaisa } from "@/server/services/fees";
import { cardState, fineFor, lateDaysOn } from "@/server/services/library";
import { cardPasses, type LibraryReportQuery } from "@/server/services/library-report";
import { LIBRARY_FEE_TYPE } from "./charges";
import { getLibrarySettings } from "./settings";

/** Rows one report holds (the page shows fewer; the file all of these). */
export const REPORT_MAX = 5000;
/** The most-read report: the top this many books. */
export const POPULAR_TOP = 100;

export type Who = { member: string; detail: string };
type Ref = { studentId: number | null; staffId: number | null };

/** Names for these people: a student's name and "ID · class — section" (this year's, else the last), staff name and designation. */
async function whoAre(sdb: SchoolDb, refs: readonly Ref[], bn: boolean) {
  const studentIds = [...new Set(refs.flatMap((r) => (r.studentId ? [r.studentId] : [])))];
  const staffIds = [...new Set(refs.flatMap((r) => (r.staffId ? [r.staffId] : [])))];
  const [students, staff] = await Promise.all([
    studentIds.length
      ? sdb.student.findMany({
          where: { id: { in: studentIds } },
          select: {
            id: true, nameBn: true, nameEn: true, studentCode: true, status: true,
            enrollments: { orderBy: [{ session: { isCurrent: "desc" } }, { session: { startDate: "desc" } }], take: 1, select: { roll: true, section: { select: { name: true } }, class: { select: { nameBn: true, nameEn: true } } } },
          },
        })
      : [],
    staffIds.length ? sdb.staff.findMany({ where: { id: { in: staffIds } }, select: { id: true, nameBn: true, nameEn: true, designation: true } }) : [],
  ]);
  const s = new Map(students.map((x) => {
    const e = x.enrollments[0];
    const cls = e ? `${bn ? e.class.nameBn || e.class.nameEn : e.class.nameEn} — ${e.section.name}` : "";
    return [x.id, { member: bn ? x.nameBn : x.nameEn || x.nameBn, detail: [x.studentCode, cls, x.status !== "ACTIVE" ? "×" : ""].filter(Boolean).join(" · ") }];
  }));
  const st = new Map(staff.map((x) => [x.id, { member: bn ? x.nameBn || x.nameEn : x.nameEn, detail: x.designation ?? "" }]));
  return (r: Ref): Who => (r.studentId ? s.get(r.studentId) : r.staffId ? st.get(r.staffId) : undefined) ?? { member: "", detail: "" };
}

export type LoanRow = Who & { staff: boolean; accessionNo: string; title: string; card: string; issuedOn: string; dueOn: string; late: number; fine: string };

/** Books out now (soonest due first); `lateOnly`: only those past due, the latest first, with the fine so far. */
export async function loansOut(sdb: SchoolDb, today: string, bn: boolean, lateOnly: boolean) {
  const rows = await sdb.bookLoan.findMany({
    where: { returnedOn: null, ...(lateOnly ? { dueOn: { lt: new Date(`${today}T00:00:00Z`) } } : {}) },
    orderBy: [{ dueOn: "asc" }, { id: "asc" }],
    take: REPORT_MAX + 1,
    select: { studentId: true, staffId: true, issuedOn: true, dueOn: true, card: { select: { number: true } }, copy: { select: { accessionNo: true, book: { select: { title: true } } } } },
  });
  const [who, settings] = await Promise.all([whoAre(sdb, rows, bn), getLibrarySettings(sdb)]);
  return {
    more: rows.length > REPORT_MAX,
    rows: rows.slice(0, REPORT_MAX).map((l): LoanRow => {
      const late = lateDaysOn(ymdOf(l.dueOn), today);
      return {
        ...who(l), staff: !!l.staffId, accessionNo: l.copy.accessionNo, title: l.copy.book.title, card: l.card.number,
        issuedOn: ymdOf(l.issuedOn), dueOn: ymdOf(l.dueOn), late, fine: late > 0 ? fineFor(late, l.staffId ? settings.staffFinePerDay : settings.finePerDay) : "0.00",
      };
    }),
  };
}

export type PopularRow = { title: string; author: string | null; category: string | null; times: number; copies: number };

/** The books lent most between `from` and `to` (both days included). */
export async function mostRead(sdb: SchoolDb, from: string, to: string) {
  const groups = await sdb.bookLoan.groupBy({ by: ["copyId"], where: { issuedOn: { gte: new Date(`${from}T00:00:00Z`), lte: new Date(`${to}T00:00:00Z`) } }, _count: { _all: true } });
  if (!groups.length) return { rows: [] as PopularRow[], more: false };
  const copies = await sdb.bookCopy.findMany({ where: { id: { in: groups.map((g) => g.copyId) } }, select: { id: true, bookId: true } });
  const bookOf = new Map(copies.map((c) => [c.id, c.bookId]));
  const times = new Map<number, number>();
  for (const g of groups) {
    const b = bookOf.get(g.copyId);
    if (b) times.set(b, (times.get(b) ?? 0) + g._count._all);
  }
  const books = await sdb.book.findMany({ where: { id: { in: [...times.keys()] } }, select: { id: true, title: true, author: true, category: true, _count: { select: { copies: true } } } });
  const rows = books
    .map((b): PopularRow => ({ title: b.title, author: b.author, category: b.category, times: times.get(b.id) ?? 0, copies: b._count.copies }))
    .sort((a, b) => b.times - a.times || a.title.localeCompare(b.title));
  return { rows: rows.slice(0, POPULAR_TOP), more: rows.length > POPULAR_TOP };
}

export type LostRow = { accessionNo: string; title: string; author: string | null; shelf: string | null; price: string | null; since: string; lastWith: string };

/** Copies marked lost, with who had it last. */
export async function lostBooks(sdb: SchoolDb, bn: boolean) {
  const rows = await sdb.bookCopy.findMany({
    where: { status: "LOST" },
    orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
    take: REPORT_MAX + 1,
    select: { accessionNo: true, shelf: true, updatedAt: true, book: { select: { title: true, author: true, price: true } }, loans: { orderBy: { id: "desc" }, take: 1, select: { studentId: true, staffId: true } } },
  });
  const who = await whoAre(sdb, rows.flatMap((c) => c.loans), bn);
  return {
    more: rows.length > REPORT_MAX,
    rows: rows.slice(0, REPORT_MAX).map((c): LostRow => {
      const last = c.loans[0];
      const w = last ? who(last) : null;
      return { accessionNo: c.accessionNo, title: c.book.title, author: c.book.author, shelf: c.shelf, price: c.book.price ? c.book.price.toFixed(2) : null, since: ymdOf(c.updatedAt), lastWith: w ? [w.member, w.detail].filter(Boolean).join(" · ") : "" };
    }),
  };
}

export type CardRow = Who & { number: string | null; state: string | null; expiresOn: string | null };

/** Members (studying students of the scope, or the active staff) and their newest card, by the filter. */
export async function memberCardsReport(sdb: SchoolDb, q: Pick<LibraryReportQuery, "scope" | "cards">, today: string, bn: boolean) {
  const refs: Ref[] =
    "staff" in q.scope
      ? (await sdb.staff.findMany({ where: { isActive: true }, orderBy: [{ nameEn: "asc" }, { id: "asc" }], select: { id: true } })).map((s) => ({ studentId: null, staffId: s.id }))
      : (
          await sdb.enrollment.findMany({
            where: { status: "ACTIVE", session: { isCurrent: true }, student: { status: "ACTIVE" }, ...("sectionId" in q.scope ? { sectionId: q.scope.sectionId } : "classId" in q.scope ? { classId: q.scope.classId } : {}) },
            orderBy: [{ class: { order: "asc" } }, { section: { name: "asc" } }, { roll: "asc" }],
            select: { studentId: true },
          })
        ).map((e) => ({ studentId: e.studentId, staffId: null }));
  const studentIds = refs.flatMap((r) => (r.studentId ? [r.studentId] : []));
  const staffIds = refs.flatMap((r) => (r.staffId ? [r.staffId] : []));
  const cards = refs.length
    ? await sdb.libraryCard.findMany({ where: { OR: [{ studentId: { in: studentIds } }, { staffId: { in: staffIds } }] }, orderBy: { id: "asc" }, select: { number: true, status: true, expiresOn: true, studentId: true, staffId: true } })
    : [];
  const newest = new Map<string, (typeof cards)[number]>();
  for (const c of cards) newest.set(c.studentId ? `s${c.studentId}` : `t${c.staffId}`, c); // the newest wins
  const passing = refs
    .map((r) => {
      const c = newest.get(r.studentId ? `s${r.studentId}` : `t${r.staffId}`);
      return { r, c, state: c ? cardState({ status: c.status, expiresOn: ymdOf(c.expiresOn) }, today) : null };
    })
    .filter((x) => cardPasses(q.cards, x.state));
  const shown = passing.slice(0, REPORT_MAX);
  const who = await whoAre(sdb, shown.map((x) => x.r), bn);
  return {
    more: passing.length > REPORT_MAX,
    rows: shown.map((x): CardRow => ({ ...who(x.r), number: x.c?.number ?? null, state: x.state, expiresOn: x.c ? ymdOf(x.c.expiresOn) : null })),
  };
}

export type LostCardRow = Who & { number: string; status: string; replacedBy: string | null; on: string; note: string | null };

/** Cards lost or replaced, newest first. */
export async function lostCards(sdb: SchoolDb, bn: boolean) {
  const rows = await sdb.libraryCard.findMany({
    where: { status: { in: ["LOST", "REPLACED"] } },
    orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
    take: REPORT_MAX + 1,
    select: { number: true, status: true, updatedAt: true, note: true, studentId: true, staffId: true, replacedBy: { select: { number: true } } },
  });
  const who = await whoAre(sdb, rows, bn);
  return {
    more: rows.length > REPORT_MAX,
    rows: rows.slice(0, REPORT_MAX).map((c): LostCardRow => ({ ...who(c), number: c.number, status: c.status, replacedBy: c.replacedBy?.number ?? null, on: ymdOf(c.updatedAt), note: c.note })),
  };
}

export type DueRow = Who & { staff: boolean; description: string; amount: string; paid: string; left: string; on: string };

/** What is still owed to the library: students' unpaid library bills, staff library dues. Oldest first. */
export async function libraryOwed(sdb: SchoolDb, bn: boolean) {
  const [bills, dues] = await Promise.all([
    sdb.invoice.findMany({
      where: { feeType: { nameEn: LIBRARY_FEE_TYPE.nameEn }, status: { in: ["UNPAID", "PARTIAL"] } },
      orderBy: [{ dueDate: "asc" }, { id: "asc" }],
      take: REPORT_MAX,
      select: { title: true, totalAmount: true, paidAmount: true, dueDate: true, enrollment: { select: { studentId: true } } },
    }),
    sdb.libraryDue.findMany({ where: { status: "DUE" }, orderBy: { id: "asc" }, take: REPORT_MAX, select: { description: true, amount: true, createdAt: true, staffId: true } }),
  ]);
  const who = await whoAre(sdb, [...bills.map((b) => ({ studentId: b.enrollment.studentId, staffId: null })), ...dues.map((d) => ({ studentId: null, staffId: d.staffId }))], bn);
  const rows: DueRow[] = [
    ...bills.map((b) => ({ ...who({ studentId: b.enrollment.studentId, staffId: null }), staff: false, description: b.title, amount: b.totalAmount.toFixed(2), paid: b.paidAmount.toFixed(2), left: fromPaisa(toPaisa(b.totalAmount.toFixed(2)) - toPaisa(b.paidAmount.toFixed(2))), on: ymdOf(b.dueDate) })),
    ...dues.map((d) => ({ ...who({ studentId: null, staffId: d.staffId }), staff: true, description: d.description, amount: d.amount.toFixed(2), paid: "0.00", left: d.amount.toFixed(2), on: ymdOf(d.createdAt) })),
  ].sort((a, b) => a.on.localeCompare(b.on));
  const total = fromPaisa(rows.reduce((s, r) => s + toPaisa(r.left), 0));
  return { rows: rows.slice(0, REPORT_MAX), more: rows.length > REPORT_MAX, total };
}
