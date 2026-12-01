// The library's bell (T16.6, /api/cron/library, every day 08:00 Dhaka): a book due within
// DUE_SOON_DAYS, a book late (its first late day, then weekly) and a card ending within
// CARD_ENDING_DAYS. A student's go to the child's own login and their guardians' (the portal, only
// a studying child); a staff member's to their own login (active staff only). Each reminder has a
// refKey (services/library.ts → libraryReminders), so running twice or skipping a day is safe.
// Only schools whose plan has the library module; students' only with the portal module too.
import "server-only";
import { addDays } from "@/lib/dates";
import { db } from "@/lib/db";
import { forSchool, type SchoolDb } from "@/server/db/school-db";
import { notify } from "@/server/notifications/notify";
import { portalUsers } from "@/server/notifications/portal-events";
import { schoolFeaturesAt } from "@/server/school/plan-access";
import { CARD_ENDING_DAYS, DUE_SOON_DAYS, libraryReminders } from "@/server/services/library";

const ymd = (d: Date) => d.toISOString().slice(0, 10);
type Who = { studentId: number | null; staffId: number | null };

/** One school's reminders; returns how many notifications were written. */
export async function libraryNoticesFor(sdb: SchoolDb, schoolId: number, today: string, opts: { students: boolean }, now = new Date()) {
  const people = opts.students ? {} : { staffId: { not: null } };
  const [loans, cards] = await Promise.all([
    sdb.bookLoan.findMany({
      where: { returnedOn: null, dueOn: { lte: new Date(`${addDays(today, DUE_SOON_DAYS)}T00:00:00Z`) }, ...people },
      select: { id: true, dueOn: true, studentId: true, staffId: true, copy: { select: { book: { select: { title: true } } } } },
    }),
    sdb.libraryCard.findMany({
      where: { status: "ACTIVE", expiresOn: { gte: new Date(`${today}T00:00:00Z`), lte: new Date(`${addDays(today, CARD_ENDING_DAYS)}T00:00:00Z`) }, ...people },
      select: { id: true, number: true, expiresOn: true, studentId: true, staffId: true },
    }),
  ]);
  const loanBy = new Map(loans.map((l) => [l.id, l]));
  const cardBy = new Map(cards.map((c) => [c.id, c]));
  const reminders = libraryReminders(loans.map((l) => ({ id: l.id, dueOn: ymd(l.dueOn) })), cards.map((c) => ({ id: c.id, expiresOn: ymd(c.expiresOn) })), today);
  if (!reminders.length) return 0;

  // Who reads each: the student's portal logins (with the child's name), or the staff member's own login.
  const whoOf = (r: (typeof reminders)[number]): Who => (r.kind === "library.cardEnding" ? cardBy.get(r.cardId)! : loanBy.get(r.loanId)!);
  const studentIds = reminders.map(whoOf).flatMap((w) => (w.studentId ? [w.studentId] : []));
  const staffIds = reminders.map(whoOf).flatMap((w) => (w.staffId ? [w.staffId] : []));
  const [portal, students, staff] = await Promise.all([
    portalUsers(sdb, studentIds),
    studentIds.length ? sdb.student.findMany({ where: { id: { in: [...new Set(studentIds)] } }, select: { id: true, nameBn: true } }) : [],
    staffIds.length ? sdb.staff.findMany({ where: { id: { in: [...new Set(staffIds)] }, isActive: true, userId: { not: null } }, select: { id: true, userId: true } }) : [],
  ]);
  const childName = new Map(students.map((s) => [s.id, s.nameBn]));
  const staffUser = new Map(staff.map((s) => [s.id, s.userId!]));

  let told = 0;
  for (const r of reminders) {
    const w = whoOf(r);
    const userIds = w.studentId ? portal.get(w.studentId) ?? [] : w.staffId && staffUser.has(w.staffId) ? [staffUser.get(w.staffId)!] : [];
    if (!userIds.length) continue;
    const who = w.studentId ? { who: "child", name: childName.get(w.studentId) ?? "" } : { who: "self", name: "" };
    const thing: Record<string, string> = r.kind === "library.cardEnding" ? { card: cardBy.get(r.cardId)!.number } : { title: loanBy.get(r.loanId)!.copy.book.title.slice(0, 80) };
    told += await notify(sdb, {
      schoolId, to: { userIds }, kind: r.kind, params: { ...who, ...thing, days: r.days },
      link: w.studentId ? "/portal/library" : null, refKey: r.refKey, at: now,
    });
  }
  return told;
}

/** `only`: these schools (the tests); otherwise every active school. */
export async function runLibraryNotices(today: string, now = new Date(), only?: readonly number[]) {
  const schools = await db.school.findMany({ where: { status: "ACTIVE", ...(only ? { id: { in: [...only] } } : {}) }, select: { id: true, code: true } });
  const report: { school: string; told: number }[] = [];
  for (const s of schools) {
    const features = await schoolFeaturesAt(s.id, now);
    if (!features.has("library")) continue;
    const told = await libraryNoticesFor(forSchool(s.id), s.id, today, { students: features.has("portal") }, now);
    report.push({ school: s.code, told });
  }
  return { schools: report };
}
