// Library cards (T16.2 the base; giving them out, renewing and replacing are T16.3), through `sdb`.
// A card belongs to a studying student or an active staff member; one ACTIVE card each (an expired
// one is still ACTIVE until renewed or replaced). Its number is LIB-<year>-NNNN from the year it is
// issued; its end comes from the school's rule: the holder's session, or months.
import "server-only";
import { dateOnly } from "@/lib/dates";
import { nextNumber } from "@/server/db/counters";
import type { SchoolDb } from "@/server/db/school-db";
import { cardCounterKey, cardExpiry, cardState, formatCardNumber } from "@/server/services/library";
import { getLibrarySettings } from "./settings";

export type Holder = { studentId: number } | { staffId: number };
type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };
const whereHolder = (h: Holder) => ("studentId" in h ? { studentId: h.studentId } : { staffId: h.staffId });

/** The holder's ACTIVE card (expired or not), if any. */
export const activeCard = (sdb: SchoolDb, h: Holder) =>
  sdb.libraryCard.findFirst({ where: { ...whereHolder(h), status: "ACTIVE" }, orderBy: { id: "desc" }, select: { id: true, number: true, issuedOn: true, expiresOn: true, status: true } });

/** Who the holder is, and when their card would end: a studying student (this year's session) or an active staff member. */
async function holderTerm(sdb: SchoolDb, h: Holder): Promise<{ sessionEnd: string | null } | null> {
  if ("studentId" in h) {
    const s = await sdb.student.findFirst({
      where: { id: h.studentId, status: "ACTIVE" },
      select: { enrollments: { where: { status: "ACTIVE", session: { isCurrent: true } }, take: 1, select: { session: { select: { endDate: true } } } } },
    });
    if (!s) return null;
    const end = s.enrollments[0]?.session.endDate;
    return { sessionEnd: end ? end.toISOString().slice(0, 10) : null };
  }
  const st = await sdb.staff.findFirst({ where: { id: h.staffId, isActive: true }, select: { id: true } });
  if (!st) return null;
  const session = await sdb.academicSession.findFirst({ where: { isCurrent: true, type: "SCHOOL" }, select: { endDate: true } });
  return { sessionEnd: session ? session.endDate.toISOString().slice(0, 10) : null };
}

/**
 * A new card (the holder has no ACTIVE one). Inside a transaction with the number; returns the
 * card. Fees are added by the caller (T16.3).
 */
export async function issueCard(sdb: SchoolDb, schoolId: number, actorId: number, h: Holder, today: string, note: string | null = null): Promise<Result<{ id: number; number: string; expiresOn: string }>> {
  const term = await holderTerm(sdb, h);
  if (!term) return { ok: false, error: "notMember" };
  const settings = await getLibrarySettings(sdb);
  const expiresOn = cardExpiry(today, settings, term.sessionEnd);
  const year = Number(today.slice(0, 4));
  return sdb.$transaction(async (tx) => {
    if (await tx.libraryCard.count({ where: { ...whereHolder(h), status: "ACTIVE" } })) return { ok: false as const, error: "hasCard" };
    const number = formatCardNumber(year, await nextNumber(tx, schoolId, cardCounterKey(year)));
    const c = await tx.libraryCard.create({ data: { schoolId, ...whereHolder(h), number, issuedOn: dateOnly(today), expiresOn: dateOnly(expiresOn), issuedById: actorId, note }, select: { id: true } });
    return { ok: true as const, id: c.id, number, expiresOn };
  });
}

/** The cards of these people (the newest each), with what they are today: for lists and the lookup. */
export async function latestCards(sdb: SchoolDb, who: { studentIds?: number[]; staffIds?: number[] }, today: string) {
  const or = [
    ...(who.studentIds?.length ? [{ studentId: { in: who.studentIds } }] : []),
    ...(who.staffIds?.length ? [{ staffId: { in: who.staffIds } }] : []),
  ];
  if (!or.length) return { student: new Map(), staff: new Map() } as { student: Map<number, CardView>; staff: Map<number, CardView> };
  const rows = await sdb.libraryCard.findMany({ where: { OR: or }, orderBy: { id: "asc" }, select: { number: true, studentId: true, staffId: true, status: true, expiresOn: true } });
  const student = new Map<number, CardView>();
  const staff = new Map<number, CardView>();
  for (const r of rows) {
    const v = { number: r.number, expiresOn: r.expiresOn.toISOString().slice(0, 10), state: cardState({ status: r.status, expiresOn: r.expiresOn.toISOString().slice(0, 10) }, today) };
    if (r.studentId) student.set(r.studentId, v); // the newest wins
    if (r.staffId) staff.set(r.staffId, v);
  }
  return { student, staff };
}
export type CardView = { number: string; expiresOn: string; state: ReturnType<typeof cardState> };
