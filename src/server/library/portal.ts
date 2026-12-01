// The portal's library page (T16.6): the chosen child's card and books, always through `sdb`
// (the caller is requirePortal, which picked a child of this login). Read only.
import "server-only";
import { ymdOf } from "@/lib/dates";
import type { SchoolDb } from "@/server/db/school-db";
import { cardState, fineFor, lateDaysOn } from "@/server/services/library";
import { getLibrarySettings } from "./settings";

/** How many returned books the page lists (newest first). */
export const PORTAL_RETURNED = 10;

export async function familyLibrary(sdb: SchoolDb, studentId: number, today: string) {
  const [card, out, returned, settings] = await Promise.all([
    // the newest card, whatever it is now (a lost one shows as lost until a new one is given)
    sdb.libraryCard.findFirst({ where: { studentId }, orderBy: { id: "desc" }, select: { number: true, issuedOn: true, expiresOn: true, status: true } }),
    sdb.bookLoan.findMany({
      where: { studentId, returnedOn: null }, orderBy: { dueOn: "asc" },
      select: { id: true, issuedOn: true, dueOn: true, copy: { select: { accessionNo: true, book: { select: { title: true, author: true } } } } },
    }),
    sdb.bookLoan.findMany({
      where: { studentId, returnedOn: { not: null } }, orderBy: [{ returnedOn: "desc" }, { id: "desc" }], take: PORTAL_RETURNED,
      select: { id: true, issuedOn: true, returnedOn: true, lateDays: true, copy: { select: { book: { select: { title: true } } } } },
    }),
    getLibrarySettings(sdb),
  ]);
  return {
    card: card ? { number: card.number, issuedOn: ymdOf(card.issuedOn), expiresOn: ymdOf(card.expiresOn), state: cardState({ status: card.status, expiresOn: ymdOf(card.expiresOn) }, today) } : null,
    out: out.map((l) => {
      const late = lateDaysOn(ymdOf(l.dueOn), today);
      // the fine so far, if returned today (what the desk will charge; the school may waive it)
      return { id: l.id, title: l.copy.book.title, author: l.copy.book.author, accessionNo: l.copy.accessionNo, issuedOn: ymdOf(l.issuedOn), dueOn: ymdOf(l.dueOn), late, fine: late > 0 ? fineFor(late, settings.finePerDay) : "0.00" };
    }),
    returned: returned.map((l) => ({ id: l.id, title: l.copy.book.title, issuedOn: ymdOf(l.issuedOn), returnedOn: ymdOf(l.returnedOn!), late: l.lateDays ?? 0 })),
  };
}
