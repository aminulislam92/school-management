// Development only (T16.8): a made-up library for a test school, so the library's pages, the
// portal and the reports have something to show. Through the real rules (createBook, issueCard,
// lendBook, returnBook): 20 books with copies on shelves; the school's rules (a small daily fine)
// unless the school saved its own; a card for every studying student of the first sections and for
// every active staff member; loans over the last six weeks — returned on time, returned late (a
// fine on the bill / in the staff dues), still out, still out and late — one lost card (a new copy
// given) and one lost book. Running it again adds nothing: books by title, cards one each, and the
// loans only when the school has none yet.
import { addDays } from "@/lib/dates";
import { forSchool, type SchoolDb } from "@/server/db/school-db";
import { createBook, updateCopy } from "@/server/library/books";
import type { BookInput } from "@/server/library/book-schema";
import { issueToAll, replaceLostCard, type Holder } from "@/server/library/cards";
import { lendBook, returnBook } from "@/server/library/loans";
import { saveLibrarySettings } from "@/server/library/settings";
import { LIBRARY_DEFAULTS } from "@/server/services/library";

// title, author, category, language, price, copies, shelf
const BOOKS: [string, string, string, "bn" | "en", string, number, string][] = [
  ["পথের পাঁচালী", "বিভূতিভূষণ বন্দ্যোপাধ্যায়", "উপন্যাস", "bn", "250.00", 4, "ক-১"],
  ["আম আঁটির ভেঁপু", "বিভূতিভূষণ বন্দ্যোপাধ্যায়", "কিশোর সাহিত্য", "bn", "120.00", 5, "ক-১"],
  ["ঠাকুরমার ঝুলি", "দক্ষিণারঞ্জন মিত্র মজুমদার", "রূপকথা", "bn", "180.00", 4, "ক-২"],
  ["গীতাঞ্জলি", "রবীন্দ্রনাথ ঠাকুর", "কবিতা", "bn", "200.00", 3, "ক-২"],
  ["সঞ্চিতা", "কাজী নজরুল ইসলাম", "কবিতা", "bn", "220.00", 3, "ক-২"],
  ["দেবদাস", "শরৎচন্দ্র চট্টোপাধ্যায়", "উপন্যাস", "bn", "150.00", 2, "ক-৩"],
  ["লালসালু", "সৈয়দ ওয়ালীউল্লাহ", "উপন্যাস", "bn", "160.00", 3, "ক-৩"],
  ["আমার বন্ধু রাশেদ", "মুহম্মদ জাফর ইকবাল", "কিশোর সাহিত্য", "bn", "170.00", 5, "খ-১"],
  ["দীপু নাম্বার টু", "মুহম্মদ জাফর ইকবাল", "কিশোর সাহিত্য", "bn", "190.00", 5, "খ-১"],
  ["হাজার বছর ধরে", "জহির রায়হান", "উপন্যাস", "bn", "140.00", 3, "খ-২"],
  ["একাত্তরের দিনগুলি", "জাহানারা ইমাম", "মুক্তিযুদ্ধ", "bn", "300.00", 3, "খ-২"],
  ["অসমাপ্ত আত্মজীবনী", "শেখ মুজিবুর রহমান", "জীবনী", "bn", "500.00", 2, "খ-৩"],
  ["বাংলাদেশের ইতিহাস", "সম্পাদনা পরিষদ", "ইতিহাস", "bn", "350.00", 2, "গ-১"],
  ["মজার গণিত", "সম্পাদনা পরিষদ", "গণিত", "bn", "130.00", 4, "গ-২"],
  ["বিজ্ঞানের মজার কথা", "সম্পাদনা পরিষদ", "বিজ্ঞান", "bn", "150.00", 4, "গ-২"],
  ["Oxford Student's Dictionary", "Oxford", "Dictionary", "en", "650.00", 2, "D-1"],
  ["Treasure Island", "Robert Louis Stevenson", "Novel", "en", "220.00", 3, "D-2"],
  ["The Jungle Book", "Rudyard Kipling", "Novel", "en", "200.00", 3, "D-2"],
  ["Gulliver's Travels", "Jonathan Swift", "Novel", "en", "240.00", 2, "D-2"],
  ["A Brief History of Time", "Stephen Hawking", "Science", "en", "450.00", 1, "D-3"],
];

const STUDENT_SECTIONS = 4; // cards for the students of this many sections (class order, then name)
const BORROWERS = 24; // students who borrow
const STAFF_BORROWERS = 4;

async function anyAvailable(sdb: SchoolDb, n: number) {
  const books = await sdb.book.findMany({ where: { isActive: true }, orderBy: { id: "asc" }, select: { id: true } });
  if (!books.length) return null;
  for (let k = 0; k < books.length; k++) {
    const c = await sdb.bookCopy.findFirst({ where: { bookId: books[(n + k) % books.length].id, status: "AVAILABLE" }, orderBy: { id: "asc" }, select: { id: true } });
    if (c) return c.id;
  }
  return null;
}

export async function fillLibraryDemo(schoolId: number, today: string) {
  const sdb = forSchool(schoolId);
  const admin = await sdb.user.findFirst({ where: { isActive: true, roles: { some: { role: "ADMIN" } } }, orderBy: { id: "asc" }, select: { id: true } });
  if (!admin) throw new Error("The school has no admin login.");
  const out = { books: 0, copies: 0, cards: 0, loans: 0, returned: 0, late: 0 };

  // the rules: a small fine, unless the school saved its own
  if (!(await sdb.librarySetting.findFirst({ select: { id: true } }))) {
    await saveLibrarySettings(sdb, schoolId, admin.id, { ...LIBRARY_DEFAULTS, finePerDay: "1.00", staffFinePerDay: "2.00", lostCardFee: "20.00" });
  }

  // the books (by title: never twice)
  const have = new Set((await sdb.book.findMany({ select: { title: true } })).map((b) => b.title));
  for (const [title, author, category, language, price, copies, shelf] of BOOKS) {
    if (have.has(title)) continue;
    const book: BookInput = { title, author, publisher: null, edition: null, year: null, isbn: null, language, category, price, notes: null };
    const r = await createBook(sdb, schoolId, book, { count: copies, accessions: null, shelf, condition: "GOOD", source: "PURCHASE", acquiredOn: addDays(today, -120) });
    if (!r.ok) throw new Error(`${title}: ${r.error}`);
    out.books++;
    out.copies += r.accessions.length;
  }

  // the cards: the first sections' students, all staff (issued two months ago)
  const cardDay = addDays(today, -60);
  const sections = await sdb.section.findMany({ where: { enrollments: { some: { status: "ACTIVE", session: { isCurrent: true } } } }, orderBy: [{ class: { order: "asc" } }, { name: "asc" }], take: STUDENT_SECTIONS, select: { id: true } });
  for (const s of sections) out.cards += (await issueToAll(sdb, schoolId, admin.id, { sectionId: s.id }, cardDay)).given;
  out.cards += (await issueToAll(sdb, schoolId, admin.id, { staff: true }, cardDay)).given;

  // the loans: only once
  if (await sdb.bookLoan.count()) return out;
  const students = await sdb.libraryCard.findMany({ where: { status: "ACTIVE", studentId: { not: null } }, orderBy: { id: "asc" }, take: BORROWERS, select: { studentId: true } });
  const staff = await sdb.libraryCard.findMany({ where: { status: "ACTIVE", staffId: { not: null } }, orderBy: { id: "asc" }, take: STAFF_BORROWERS, select: { staffId: true } });
  const holders: Holder[] = [...students.map((c) => ({ studentId: c.studentId! })), ...staff.map((c) => ({ staffId: c.staffId! }))];
  let n = 0;
  const lend = async (h: Holder, on: string) => {
    const copyId = await anyAvailable(sdb, n++);
    if (!copyId) return null;
    const r = await lendBook(sdb, schoolId, admin.id, h, copyId, on);
    if (!r.ok) return null;
    out.loans++;
    return r.loanId;
  };
  const back = async (loanId: number | null, on: string) => {
    if (!loanId) return;
    const r = await returnBook(sdb, schoolId, admin.id, loanId, on);
    if (r.ok) {
      out.returned++;
      if (r.late > 0) out.late++;
    }
  };
  for (const [i, h] of holders.entries()) {
    const staffMember = "staffId" in h;
    const days = staffMember ? 30 : 14;
    // six weeks ago: back on time, or (every fourth) a few days late
    const first = await lend(h, addDays(today, -42));
    await back(first, addDays(today, -42 + (i % 4 === 0 ? days + 4 : days - 3)));
    // three weeks ago: back, or (every third) still out and late
    const second = await lend(h, addDays(today, -21));
    if (i % 3 !== 0 || staffMember) await back(second, addDays(today, -12));
    // this week: out, not due yet (not for those with a late book: the desk wouldn't lend)
    if (i % 3 !== 0 || staffMember) await lend(h, addDays(today, -3));
  }

  // one lost card (a new copy given), one lost book (a copy on the shelf)
  const lostCardOf = students.at(-1)?.studentId;
  if (lostCardOf) await replaceLostCard(sdb, schoolId, admin.id, { studentId: lostCardOf }, addDays(today, -10));
  const shelfCopy = await sdb.bookCopy.findFirst({ where: { status: "AVAILABLE" }, orderBy: { id: "desc" }, select: { id: true } });
  if (shelfCopy) await updateCopy(sdb, shelfCopy.id, { shelf: null, condition: "GOOD", status: "LOST", notes: "ডেমো: খুঁজে পাওয়া যাচ্ছে না" });
  return out;
}

