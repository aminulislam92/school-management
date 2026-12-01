// The library's books and copies (T16.1), always through `sdb`; the caller checks library.manage.
// Accession numbers are unique in the school: the school's own (any running number is moved past
// the largest it gives) or the next running number, skipping any already taken. Nothing is
// deleted: a book goes inactive, a copy WITHDRAWN or LOST; ON_LOAN is lending's (T16.5).
import "server-only";
import type { Prisma } from "@prisma/client";
import { toEnglishDigits } from "@/lib/bangla";
import { dateOnly } from "@/lib/dates";
import { ACCESSION_KEY, nextNumber, raiseCounter } from "@/server/db/counters";
import type { SchoolDb } from "@/server/db/school-db";
import { type BookCsvLine, type BookInput, COPY_HAND_STATUSES, type CopyCondition, type CopySpec, largestNumber } from "./book-schema";

type Tx = Parameters<Parameters<SchoolDb["$transaction"]>[0]>[0];
type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };
export const BOOKS_PAGE_SIZE = 30;

const bookData = (b: BookInput) => ({ ...b, price: b.price });

/** The books (active first), searched by title, author, ISBN or an accession number; with copies on the shelf / in all. */
export async function listBooks(sdb: SchoolDb, f: { q: string; page: number }) {
  const q = f.q.trim().slice(0, 60);
  const digits = toEnglishDigits(q).replace(/[\s-]/g, "");
  const or: Prisma.BookWhereInput[] = [{ title: { contains: q } }, { author: { contains: q } }, { copies: { some: { accessionNo: toEnglishDigits(q) } } }];
  if (/^[\dX]{10,13}$/i.test(digits)) or.push({ isbn: digits.toUpperCase() });
  const where: Prisma.BookWhereInput = q ? { OR: or } : {};
  const [total, rows] = await Promise.all([
    sdb.book.count({ where }),
    sdb.book.findMany({
      where,
      orderBy: [{ isActive: "desc" }, { title: "asc" }, { id: "asc" }],
      skip: (f.page - 1) * BOOKS_PAGE_SIZE,
      take: BOOKS_PAGE_SIZE,
      select: { id: true, title: true, author: true, edition: true, isbn: true, category: true, isActive: true },
    }),
  ]);
  const counts = rows.length ? await sdb.bookCopy.groupBy({ by: ["bookId", "status"], where: { bookId: { in: rows.map((r) => r.id) } }, _count: { _all: true } }) : [];
  const of = (id: number, status?: string) => counts.filter((c) => c.bookId === id && (!status || c.status === status)).reduce((n, c) => n + c._count._all, 0);
  return { total, rows: rows.map((r) => ({ ...r, copies: of(r.id) - of(r.id, "WITHDRAWN"), available: of(r.id, "AVAILABLE") })) };
}

export async function getBook(sdb: SchoolDb, id: number) {
  return sdb.book.findFirst({
    where: { id },
    select: {
      id: true, title: true, author: true, publisher: true, edition: true, year: true, isbn: true, language: true, category: true, price: true, notes: true, isActive: true,
      copies: { orderBy: { id: "asc" }, select: { id: true, accessionNo: true, shelf: true, condition: true, status: true, source: true, acquiredOn: true, notes: true } },
    },
  });
}

/** Accession numbers already used in this school, of these. */
async function taken(tx: Tx | SchoolDb, list: readonly string[]) {
  if (!list.length) return [];
  return (await tx.bookCopy.findMany({ where: { accessionNo: { in: [...list] } }, select: { accessionNo: true } })).map((c) => c.accessionNo);
}

/** Make the copies: the given numbers, or the next free running ones. Inside the caller's transaction. */
async function makeCopies(tx: Tx, schoolId: number, bookId: number, spec: CopySpec): Promise<string[]> {
  let numbers = spec.accessions;
  if (numbers) {
    await raiseCounter(tx, schoolId, ACCESSION_KEY, largestNumber(numbers));
  } else {
    numbers = [];
    while (numbers.length < spec.count) {
      const n = String(await nextNumber(tx, schoolId, ACCESSION_KEY));
      if ((await taken(tx, [n])).length === 0) numbers.push(n); // a number the school gave by hand earlier is skipped
    }
  }
  await tx.bookCopy.createMany({
    data: numbers.map((accessionNo) => ({ schoolId, bookId, accessionNo, shelf: spec.shelf, condition: spec.condition, source: spec.source, acquiredOn: spec.acquiredOn ? dateOnly(spec.acquiredOn) : null })),
  });
  return numbers;
}

/** A new book with its copies. */
export async function createBook(sdb: SchoolDb, schoolId: number, book: BookInput, spec: CopySpec): Promise<Result<{ id: number; accessions: string[] }>> {
  if (spec.accessions) {
    const used = await taken(sdb, spec.accessions);
    if (used.length) return { ok: false, error: `taken:${used.slice(0, 5).join(", ")}` };
  }
  return sdb.$transaction(async (tx) => {
    const b = await tx.book.create({ data: { schoolId, ...bookData(book) }, select: { id: true } });
    const accessions = await makeCopies(tx, schoolId, b.id, spec);
    return { ok: true as const, id: b.id, accessions };
  });
}

export async function updateBook(sdb: SchoolDb, id: number, book: BookInput, isActive: boolean): Promise<Result> {
  const r = await sdb.book.updateMany({ where: { id }, data: { ...bookData(book), isActive } });
  return r.count === 1 ? { ok: true } : { ok: false, error: "notFound" };
}

/** More copies of a book. */
export async function addCopies(sdb: SchoolDb, schoolId: number, bookId: number, spec: CopySpec): Promise<Result<{ accessions: string[] }>> {
  if (!(await sdb.book.count({ where: { id: bookId } }))) return { ok: false, error: "notFound" };
  if (spec.accessions) {
    const used = await taken(sdb, spec.accessions);
    if (used.length) return { ok: false, error: `taken:${used.slice(0, 5).join(", ")}` };
  }
  const accessions = await sdb.$transaction((tx) => makeCopies(tx, schoolId, bookId, spec));
  return { ok: true, accessions };
}

/** One copy by hand: shelf, condition, note, and available / lost / withdrawn (never while on loan). */
export async function updateCopy(sdb: SchoolDb, copyId: number, input: { shelf: string | null; condition: CopyCondition; status: (typeof COPY_HAND_STATUSES)[number]; notes: string | null }): Promise<Result> {
  const c = await sdb.bookCopy.findFirst({ where: { id: copyId }, select: { status: true } });
  if (!c) return { ok: false, error: "notFound" };
  if (c.status === "ON_LOAN" && input.status !== "AVAILABLE") return { ok: false, error: "onLoan" };
  await sdb.bookCopy.update({ where: { id: copyId }, data: { shelf: input.shelf, condition: input.condition, notes: input.notes, ...(c.status === "ON_LOAN" ? {} : { status: input.status }) } });
  return { ok: true };
}

// ── CSV ─────────────────────────────────────────────────────────────────

export type BookPlanLine = Omit<BookCsvLine, "book" | "copies"> & { status: "new" | "more" | "error"; bookId: number | null; book: BookInput | null; copies: CopySpec | null };

/**
 * What saving the file would do: a book whose ISBN the library already has gets more copies
 * ("more"); otherwise a new book. Accession numbers already used here make the line an error.
 */
export async function planBookImport(sdb: SchoolDb, lines: readonly BookCsvLine[]): Promise<BookPlanLine[]> {
  const isbns = [...new Set(lines.flatMap((l) => (l.book?.isbn ? [l.book.isbn] : [])))];
  const known = isbns.length ? await sdb.book.findMany({ where: { isbn: { in: isbns } }, orderBy: { id: "asc" }, select: { id: true, isbn: true } }) : [];
  const used = new Set(await taken(sdb, lines.flatMap((l) => l.copies?.accessions ?? [])));
  return lines.map((l) => {
    if (l.errors.length || !l.book || !l.copies) return { ...l, status: "error" as const, bookId: null };
    const clash = (l.copies.accessions ?? []).filter((a) => used.has(a));
    if (clash.length) return { ...l, status: "error" as const, bookId: null, errors: [`taken:${clash.slice(0, 5).join(", ")}`] };
    const hit = l.book.isbn ? known.find((k) => k.isbn === l.book!.isbn) : undefined;
    return { ...l, status: hit ? ("more" as const) : ("new" as const), bookId: hit?.id ?? null };
  });
}

/** Save the good lines, each in its own transaction (one bad line doesn't stop the rest). */
export async function importBooks(sdb: SchoolDb, schoolId: number, lines: readonly BookCsvLine[]) {
  const plan = await planBookImport(sdb, lines);
  let books = 0;
  let copies = 0;
  for (const l of plan) {
    if (l.status === "error" || !l.book || !l.copies) continue;
    const r = l.status === "more" && l.bookId ? await addCopies(sdb, schoolId, l.bookId, l.copies) : await createBook(sdb, schoolId, l.book, l.copies);
    if (r.ok) {
      if (l.status === "new") books++;
      copies += r.accessions.length;
    } else {
      l.status = "error";
      l.errors = [r.error];
    }
  }
  return { plan, books, copies };
}
