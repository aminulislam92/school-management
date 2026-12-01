// Library cards (T16.2 the base; T16.3 giving, renewing, replacing, fees), through `sdb`; the
// caller checks library.manage. A card belongs to a studying student or an active staff member;
// one ACTIVE card each (an expired one is still ACTIVE until renewed or replaced). Its number is
// LIB-<year>-NNNN from the year it is issued; its end comes from the school's rule.
// Fees: a student's on their fee bill (fee type "Library Fee", the usual receipt at the counter);
// a staff member's in their library dues (accounts marks them paid). The librarian never takes money.
import "server-only";
import { dateOnly } from "@/lib/dates";
import { amountText } from "@/lib/money";
import { audit } from "@/server/audit";
import { nextNumber } from "@/server/db/counters";
import type { SchoolDb } from "@/server/db/school-db";
import { toPaisa } from "@/server/services/fees";
import { cardCounterKey, cardExpiry, cardState, formatCardNumber, renewDue } from "@/server/services/library";
import { getLibrarySettings } from "./settings";

export type Holder = { studentId: number } | { staffId: number };
type Tx = Parameters<Parameters<SchoolDb["$transaction"]>[0]>[0];
type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };
const whereHolder = (h: Holder) => ("studentId" in h ? { studentId: h.studentId } : { staffId: h.staffId });

/** The fee type a student's library charges are billed under (made the first time). */
export const LIBRARY_FEE_TYPE = { nameBn: "লাইব্রেরি ফি", nameEn: "Library Fee" } as const;
/** How a charge reads on the bill or in the dues (Bangla, as the school's papers are). */
const FEE_TEXT = { CARD_FEE: "লাইব্রেরি কার্ড ফি", LOST_CARD: "হারানো লাইব্রেরি কার্ডের ফি" } as const;

/** The holder's ACTIVE card (expired or not), if any. */
export const activeCard = (sdb: SchoolDb | Tx, h: Holder) =>
  sdb.libraryCard.findFirst({ where: { ...whereHolder(h), status: "ACTIVE" }, orderBy: { id: "desc" }, select: { id: true, number: true, issuedOn: true, expiresOn: true, status: true } });

type Term = { sessionEnd: string | null; enrollment: { id: number; sessionId: number } | null; label: string };

/** Who the holder is, and when their card would end: a studying student (this year's session) or an active staff member. */
async function holderTerm(sdb: SchoolDb, h: Holder): Promise<Term | null> {
  if ("studentId" in h) {
    const s = await sdb.student.findFirst({
      where: { id: h.studentId, status: "ACTIVE" },
      select: { studentCode: true, enrollments: { where: { status: "ACTIVE", session: { isCurrent: true } }, take: 1, select: { id: true, sessionId: true, session: { select: { endDate: true } } } } },
    });
    if (!s) return null;
    const e = s.enrollments[0];
    return { sessionEnd: e ? e.session.endDate.toISOString().slice(0, 10) : null, enrollment: e ? { id: e.id, sessionId: e.sessionId } : null, label: s.studentCode };
  }
  const st = await sdb.staff.findFirst({ where: { id: h.staffId, isActive: true }, select: { nameEn: true } });
  if (!st) return null;
  const session = await sdb.academicSession.findFirst({ where: { isCurrent: true, type: "SCHOOL" }, select: { endDate: true } });
  return { sessionEnd: session ? session.endDate.toISOString().slice(0, 10) : null, enrollment: null, label: st.nameEn };
}

/** A new number and card row, inside the caller's transaction. */
async function makeCard(tx: Tx, schoolId: number, actorId: number, h: Holder, today: string, expiresOn: string, note: string | null) {
  const year = Number(today.slice(0, 4));
  const number = formatCardNumber(year, await nextNumber(tx, schoolId, cardCounterKey(year)));
  const c = await tx.libraryCard.create({ data: { schoolId, ...whereHolder(h), number, issuedOn: dateOnly(today), expiresOn: dateOnly(expiresOn), issuedById: actorId, note }, select: { id: true } });
  return { id: c.id, number };
}

/**
 * A fee for a card: on the student's bill (this year's enrollment), or in the staff member's
 * dues. Nothing when the amount is 0. A student without this year's enrollment can't be billed:
 * "noBill" (the card is still given). Logged.
 */
async function charge(tx: Tx, schoolId: number, actorId: number, h: Holder, term: Term, kind: keyof typeof FEE_TEXT, amount: string, card: { id: number; number: string }, today: string): Promise<"billed" | "due" | "none" | "noBill"> {
  if (toPaisa(amount) <= 0) return "none";
  const description = `${FEE_TEXT[kind]} — ${card.number}`;
  if ("staffId" in h) {
    const d = await tx.libraryDue.create({ data: { schoolId, staffId: h.staffId, kind, description, amount, cardId: card.id, createdById: actorId }, select: { id: true } });
    await audit(tx, { schoolId, userId: actorId, action: "CREATE", entity: "LibraryDue", entityId: d.id, after: { staff: term.label, description, amount: amountText(amount) } });
    return "due";
  }
  if (!term.enrollment) return "noBill";
  const type =
    (await tx.feeType.findFirst({ where: { nameEn: LIBRARY_FEE_TYPE.nameEn }, select: { id: true } })) ??
    (await tx.feeType.create({ data: { schoolId, nameBn: LIBRARY_FEE_TYPE.nameBn, nameEn: LIBRARY_FEE_TYPE.nameEn, frequency: "ONE_TIME" }, select: { id: true } }));
  const inv = await tx.invoice.create({
    data: {
      schoolId, enrollmentId: term.enrollment.id, sessionId: term.enrollment.sessionId, feeTypeId: type.id, title: description, dueDate: dateOnly(today), totalAmount: amount,
      lines: { create: [{ type: "FEE", description, amount, createdById: actorId }] },
    },
    select: { id: true },
  });
  await audit(tx, { schoolId, userId: actorId, action: "CREATE", entity: "Invoice", entityId: inv.id, after: { student: term.label, title: description, amount: amountText(amount) } });
  return "billed";
}

export type CardDone = { id: number; number: string; expiresOn: string; fee: "billed" | "due" | "none" | "noBill" };

/** A new card for someone with no ACTIVE card; the card fee when `withFee`. */
export async function issueCard(sdb: SchoolDb, schoolId: number, actorId: number, h: Holder, today: string, opts: { withFee?: boolean; note?: string | null } = {}): Promise<Result<CardDone>> {
  const term = await holderTerm(sdb, h);
  if (!term) return { ok: false, error: "notMember" };
  const settings = await getLibrarySettings(sdb);
  const expiresOn = cardExpiry(today, settings, term.sessionEnd);
  return sdb.$transaction(async (tx) => {
    if (await tx.libraryCard.count({ where: { ...whereHolder(h), status: "ACTIVE" } })) return { ok: false as const, error: "hasCard" };
    const card = await makeCard(tx, schoolId, actorId, h, today, expiresOn, opts.note ?? null);
    const fee = opts.withFee ? await charge(tx, schoolId, actorId, h, term, "CARD_FEE", settings.cardFee, card, today) : "none";
    return { ok: true as const, ...card, expiresOn, fee };
  });
}

/** Renew: the same card (number kept), its end moved on from today; the card fee when `withFee`. Only when due (renewDue). */
export async function renewCard(sdb: SchoolDb, schoolId: number, actorId: number, h: Holder, today: string, opts: { withFee?: boolean } = {}): Promise<Result<CardDone>> {
  const term = await holderTerm(sdb, h);
  if (!term) return { ok: false, error: "notMember" };
  const settings = await getLibrarySettings(sdb);
  const expiresOn = cardExpiry(today, settings, term.sessionEnd);
  return sdb.$transaction(async (tx) => {
    const c = await activeCard(tx, h);
    if (!c) return { ok: false as const, error: "noCard" };
    if (!renewDue(c.expiresOn.toISOString().slice(0, 10), expiresOn, today, settings.validity)) return { ok: false as const, error: "notDue" };
    await tx.libraryCard.update({ where: { id: c.id }, data: { expiresOn: dateOnly(expiresOn), renewedOn: dateOnly(today), printedAt: null } }); // a new end: to print again
    const fee = opts.withFee ? await charge(tx, schoolId, actorId, h, term, "CARD_FEE", settings.cardFee, c, today) : "none";
    return { ok: true as const, id: c.id, number: c.number, expiresOn, fee };
  });
}

/** A lost card: it stops working (LOST) and a new number takes its place, to the same end; the lost-card fee when `withFee`. */
export async function replaceLostCard(sdb: SchoolDb, schoolId: number, actorId: number, h: Holder, today: string, opts: { withFee?: boolean } = {}): Promise<Result<CardDone & { old: string }>> {
  const term = await holderTerm(sdb, h);
  if (!term) return { ok: false, error: "notMember" };
  const settings = await getLibrarySettings(sdb);
  return sdb.$transaction(async (tx) => {
    const old = await activeCard(tx, h);
    if (!old) return { ok: false as const, error: "noCard" };
    const oldEnd = old.expiresOn.toISOString().slice(0, 10);
    const expiresOn = oldEnd >= today ? oldEnd : cardExpiry(today, settings, term.sessionEnd);
    const took = await tx.libraryCard.updateMany({ where: { id: old.id, status: "ACTIVE" }, data: { status: "LOST" } });
    if (took.count !== 1) return { ok: false as const, error: "noCard" };
    const card = await makeCard(tx, schoolId, actorId, h, today, expiresOn, null);
    await tx.libraryCard.update({ where: { id: old.id }, data: { replacedById: card.id } });
    const fee = opts.withFee ? await charge(tx, schoolId, actorId, h, term, "LOST_CARD", settings.lostCardFee, card, today) : "none";
    return { ok: true as const, ...card, expiresOn, fee, old: old.number };
  });
}

export type Scope = { sectionId: number } | { classId: number } | { staff: true };

/** The studying students of a section or class this year, or the active staff. */
async function scopeHolders(sdb: SchoolDb, scope: Scope): Promise<Holder[]> {
  if ("staff" in scope) return (await sdb.staff.findMany({ where: { isActive: true }, orderBy: { id: "asc" }, select: { id: true } })).map((s) => ({ staffId: s.id }));
  const rows = await sdb.enrollment.findMany({
    where: { status: "ACTIVE", session: { isCurrent: true }, student: { status: "ACTIVE" }, ...("sectionId" in scope ? { sectionId: scope.sectionId } : { classId: scope.classId }) },
    orderBy: [{ sectionId: "asc" }, { roll: "asc" }],
    select: { studentId: true },
  });
  return rows.map((r) => ({ studentId: r.studentId }));
}

/** Everyone in the scope without an ACTIVE card gets one (each in its own transaction). */
export async function issueToAll(sdb: SchoolDb, schoolId: number, actorId: number, scope: Scope, today: string, opts: { withFee?: boolean } = {}) {
  let given = 0;
  let had = 0;
  let noBill = 0;
  for (const h of await scopeHolders(sdb, scope)) {
    const r = await issueCard(sdb, schoolId, actorId, h, today, opts);
    if (r.ok) {
      given++;
      if (r.fee === "noBill") noBill++;
    } else had++;
  }
  return { given, had, noBill };
}

/** Everyone in the scope whose ACTIVE card is due for renewal (after promotion: the new session's end). */
export async function renewAll(sdb: SchoolDb, schoolId: number, actorId: number, scope: Scope, today: string, opts: { withFee?: boolean } = {}) {
  let renewed = 0;
  let skipped = 0;
  for (const h of await scopeHolders(sdb, scope)) {
    const r = await renewCard(sdb, schoolId, actorId, h, today, opts);
    if (r.ok) renewed++;
    else skipped++;
  }
  return { renewed, skipped };
}

/** One member's cards, newest first, and the dues (staff). */
export async function memberCards(sdb: SchoolDb, h: Holder) {
  const [cards, dues] = await Promise.all([
    sdb.libraryCard.findMany({ where: whereHolder(h), orderBy: { id: "desc" }, select: { id: true, number: true, issuedOn: true, expiresOn: true, renewedOn: true, status: true, replacedBy: { select: { number: true } } } }),
    "staffId" in h ? sdb.libraryDue.findMany({ where: { staffId: h.staffId }, orderBy: { id: "desc" }, select: { id: true, description: true, amount: true, status: true, createdAt: true } }) : Promise.resolve([]),
  ]);
  return { cards, dues };
}

/** The cards of these people (the newest each), with what they are today: for lists and the lookup. */
export async function latestCards(sdb: SchoolDb, who: { studentIds?: number[]; staffIds?: number[] }, today: string) {
  const or = [
    ...(who.studentIds?.length ? [{ studentId: { in: who.studentIds } }] : []),
    ...(who.staffIds?.length ? [{ staffId: { in: who.staffIds } }] : []),
  ];
  const student = new Map<number, CardView>();
  const staff = new Map<number, CardView>();
  if (!or.length) return { student, staff };
  const rows = await sdb.libraryCard.findMany({ where: { OR: or }, orderBy: { id: "asc" }, select: { number: true, studentId: true, staffId: true, status: true, expiresOn: true } });
  for (const r of rows) {
    const expiresOn = r.expiresOn.toISOString().slice(0, 10);
    const v = { number: r.number, expiresOn, state: cardState({ status: r.status, expiresOn }, today) };
    if (r.studentId) student.set(r.studentId, v); // the newest wins
    if (r.staffId) staff.set(r.staffId, v);
  }
  return { student, staff };
}
export type CardView = { number: string; expiresOn: string; state: ReturnType<typeof cardState> };
