// T16.6: the library's part of a student's TC (called from src/server/students/leaving.ts).
// - Books still out are listed on the TC page as a warning; when the school ticked "a book still
//   out stops the TC" (LibrarySetting.tcBlocks) the TC is refused until they are returned.
//   Either way the loans stay open: the book can still be returned at the desk later.
// - The student's ACTIVE card is cancelled inside the TC's transaction, its note marked "[TC]" so
//   taking the TC back (undo) can make that same card ACTIVE again.
import "server-only";
import { ymdOf } from "@/lib/dates";
import type { SchoolDb } from "@/server/db/school-db";
import type { Tx } from "./charges";
import { getLibrarySettings } from "./settings";

export const TC_CARD_NOTE = "[TC]";

export type BookOut = { accessionNo: string; title: string; dueOn: string };

/** The books a student still has, oldest due first. */
export async function studentBooksOut(sdb: SchoolDb, studentId: number): Promise<BookOut[]> {
  const rows = await sdb.bookLoan.findMany({
    where: { studentId, returnedOn: null },
    orderBy: { dueOn: "asc" },
    select: { dueOn: true, copy: { select: { accessionNo: true, book: { select: { title: true } } } } },
  });
  return rows.map((r) => ({ accessionNo: r.copy.accessionNo, title: r.copy.book.title, dueOn: ymdOf(r.dueOn) }));
}

/** What the TC page and issueTc need: the books out and whether they stop the TC. */
export async function tcLibraryCheck(sdb: SchoolDb, studentId: number) {
  const [books, settings] = await Promise.all([studentBooksOut(sdb, studentId), getLibrarySettings(sdb)]);
  return { books, blocks: books.length > 0 && settings.tcBlocks };
}

/** Inside the TC's transaction: the ACTIVE card becomes CANCELLED. Returns its number (for the log). */
export async function cancelCardForTc(tx: Tx, studentId: number): Promise<string | null> {
  const card = await tx.libraryCard.findFirst({ where: { studentId, status: "ACTIVE" }, orderBy: { id: "desc" }, select: { id: true, number: true, note: true } });
  if (!card) return null;
  const note = `${TC_CARD_NOTE} ${card.note ?? ""}`.trim().slice(0, 200);
  await tx.libraryCard.update({ where: { id: card.id }, data: { status: "CANCELLED", note } });
  return card.number;
}

/** Inside the undo's transaction: the card the TC cancelled is ACTIVE again (unless another was given since). */
export async function restoreCardAfterUndo(tx: Tx, studentId: number): Promise<string | null> {
  if (await tx.libraryCard.findFirst({ where: { studentId, status: "ACTIVE" }, select: { id: true } })) return null;
  const card = await tx.libraryCard.findFirst({ where: { studentId, status: "CANCELLED", note: { startsWith: TC_CARD_NOTE } }, orderBy: { id: "desc" }, select: { id: true, number: true, note: true } });
  if (!card) return null;
  const note = (card.note ?? "").slice(TC_CARD_NOTE.length).trim() || null;
  await tx.libraryCard.update({ where: { id: card.id }, data: { status: "ACTIVE", note } });
  return card.number;
}
