// Choosing the children (T6.11), per class of a circular. Always `sdb`.
//
//   1. Applications close (the class's dates are over, or the school stopped the class).
//   2. EXAM: the office types each accepted child's test marks (or "absent").
//   3. Run: the lottery / marks / GPA order (services/admission-selection.ts) makes the merit
//      list (SELECTED), the waiting list (WAITING) and the rest (NOT_SELECTED). Until it is
//      published it can be run again (a new lottery code each time — the audit log keeps them all)
//      or taken back; parents still see "accepted".
//   4. Publish: the lists are fixed, parents see their result (copy, the website's result page,
//      one SMS each).
//   5. Afterwards: a chosen child who doesn't come can be taken off (with a reason), and the next
//      one on the waiting list called; the chosen are admitted as students — one by one through
//      the admission form filled from the application, or all at once into a section.
//   T10.2: the last day to get admitted (the class's, set when publishing; a called child's own),
//      reminders by SMS (deadline-job.ts), and those past it taken off with the next ones called
//      in one click (lapseAndCall). Rules: services/admission-deadline.ts.
import "server-only";
import { randomBytes } from "node:crypto";
import { Prisma, type AdmissionSelection, type ApplicationStatus } from "@prisma/client";
import { dateOnly, toDhakaYmd, ymdOf } from "@/lib/dates";
import { audit } from "@/server/audit";
import type { SchoolDb } from "@/server/db/school-db";
import { lapsed } from "@/server/services/admission-deadline";
import { docsNotSeen } from "./admission-docs";
import { settleAdmissionFee } from "./admission-fee";
import { readSubjectIds } from "./application-subjects";
import { quotaSeats, quotasOn, readQuotas } from "./quota-schema";
import { choose, WAITLIST_MAX } from "@/server/services/admission-selection";
import { hundredths, readExamSubjects, subjectTotal } from "@/server/services/admission-exam-plan";
import { AdmissionInput } from "@/server/students/admission-schema";
import { admitStudent } from "@/server/students/admission";
import { seatPhase } from "./admission-schema";

type Result = { ok: true } | { ok: false; error: string };
const CHOSEN: ApplicationStatus[] = ["SELECTED", "WAITING", "NOT_SELECTED"];
/** Who takes part: accepted, or already placed by a run (a run again starts from them). */
const IN_RUN: ApplicationStatus[] = ["PAID", ...CHOSEN];

const seatSelect = {
  id: true, circularId: true, classId: true, seats: true, selection: true, isOpen: true, applyFrom: true, applyTo: true,
  lotterySeed: true, selectedAt: true, resultAt: true, resultNote: true, examAt: true, examPlace: true, examNote: true, admitBy: true, docs: true, examRooms: true, examSubjects: true,
  class: { select: { id: true, nameBn: true, nameEn: true, hasGroups: true } },
  circular: { select: { id: true, title: true, sessionId: true, publishedAt: true, applyFrom: true, applyTo: true, session: { select: { name: true } } } },
} as const;

const findSeat = (sdb: SchoolDb, seatId: number) => sdb.admissionSeat.findUnique({ where: { id: seatId }, select: seatSelect });
type Seat = NonNullable<Awaited<ReturnType<typeof findSeat>>>;

/** The class's applications can no longer come in: its dates are over, or it was stopped. */
export const closedFor = (seat: Pick<Seat, "isOpen" | "applyFrom" | "applyTo" | "circular">, now: Date) => {
  const p = seatPhase(seat.circular, seat, now);
  return p === "closed" || p === "stopped";
};

// ── The office's page ──────────────────────────────────────────────────

/** Everything the choosing page shows for one class. */
export async function selectionBoard(sdb: SchoolDb, circularId: number, seatId: number) {
  const seat = await sdb.admissionSeat.findFirst({ where: { id: seatId, circularId }, select: seatSelect });
  if (!seat) return null;
  const [rows, counts, pendingTrx] = await Promise.all([
    sdb.admissionApplication.findMany({
      where: { seatId, status: { in: [...IN_RUN, "ADMITTED"] } },
      orderBy: [{ meritPos: { sort: "asc", nulls: "last" } }, { appNo: "asc" }],
      select: {
        id: true, appNo: true, status: true, nameBn: true, nameEn: true, fatherName: true, phone: true, sscGpa: true, examMarks: true, examAbsent: true, meritPos: true, decisionNote: true, examRoll: true,
        admitBy: true, lapsedAt: true, studentId: true, confirmedAt: true, documents: { select: { kind: true, seenAt: true } }, quota: true, quotaRefused: true, twinAppNo: true, selectedVia: true, examSubjectMarks: true,
        group: { select: { nameBn: true, nameEn: true } }, student: { select: { id: true, studentCode: true } },
      },
    }),
    sdb.admissionApplication.groupBy({ by: ["status"], where: { seatId }, _count: { _all: true } }),
    sdb.admissionPayment.count({ where: { status: "PENDING", method: { in: ["BKASH", "NAGAD", "ROCKET"] }, application: { seatId } } }),
  ]);
  const count = (s: ApplicationStatus) => counts.find((c) => c.status === s)?._count._all ?? 0;
  return {
    seat,
    rows: rows.map((r) => ({ ...r, admitBy: r.admitBy && ymdOf(r.admitBy), sscGpa: r.sscGpa?.toFixed(2) ?? null, examMarks: r.examMarks === null ? null : Number(r.examMarks).toString() })),
    unpaid: count("SUBMITTED"),
    pendingTrx,
    // accepted after the last run: not in its lists (run again before publishing)
    lateAccepted: seat.selectedAt ? count("PAID") : 0,
  };
}
export type SelectionBoard = NonNullable<Awaited<ReturnType<typeof selectionBoard>>>;

// ── Exam marks ─────────────────────────────────────────────────────────

export type MarkEntry = { id: number; marks: string; absent: boolean; subjects?: string[] };

/**
 * The admission test's marks (0–999.99, up to 2 decimals) or "absent" for the accepted children.
 * Before publishing only; a changed mark takes back a run made with the old ones.
 */
export async function saveExamMarks(sdb: SchoolDb, schoolId: number, seatId: number, entries: MarkEntry[], actorId: number): Promise<Result & { errors?: Record<string, string> }> {
  const seat = await findSeat(sdb, seatId);
  if (!seat) return { ok: false, error: "notFound" };
  if (seat.selection !== "EXAM") return { ok: false, error: "notExam" };
  if (seat.resultAt) return { ok: false, error: "published" };
  // T10.7: a class whose test has subjects takes them, and its total is their sum
  const subjects = readExamSubjects((await sdb.admissionSeat.findUniqueOrThrow({ where: { id: seatId }, select: { examSubjects: true } })).examSubjects);
  const apps = await sdb.admissionApplication.findMany({ where: { seatId, status: { in: IN_RUN } }, select: { id: true, appNo: true, examMarks: true, examAbsent: true, examSubjectMarks: true } });
  const byId = new Map(apps.map((a) => [a.id, a]));
  const errors: Record<string, string> = {};
  type Marks = Record<string, string> | null;
  const changes: { id: number; appNo: string; marks: string | null; absent: boolean; split: Marks; before: { marks: string | null; absent: boolean; split: Marks } }[] = [];
  const splitOf = (m: unknown): Marks => (m && typeof m === "object" && !Array.isArray(m) ? (m as Record<string, string>) : null);
  const shown = (marks: string | null, absent: boolean, split: Marks) =>
    absent ? "absent" : split && marks ? `${marks} (${Object.entries(split).map(([k, v]) => `${k} ${v}`).join(", ")})` : marks;
  for (const e of entries) {
    const a = byId.get(e.id);
    if (!a) continue;
    let marks: string | null = null;
    let split: Marks = null;
    if (subjects.length > 0) {
      if (!e.absent) {
        const r = subjectTotal(subjects, e.subjects ?? []);
        if (!r.ok) {
          errors[`${e.id}_${r.index}`] = r.error;
          continue;
        }
        marks = r.total;
        split = r.marks;
      }
    } else {
      const text = e.marks.trim();
      const h = text === "" ? null : hundredths(text); // Bangla digits too (৭০)
      if (!e.absent && text !== "" && h === null) {
        errors[e.id] = "marks";
        continue;
      }
      marks = e.absent || h === null ? null : (h / 100).toFixed(2);
    }
    const before = { marks: a.examMarks === null ? null : Number(a.examMarks).toFixed(2), absent: a.examAbsent, split: splitOf(a.examSubjectMarks) };
    if (before.marks !== marks || before.absent !== e.absent || JSON.stringify(before.split) !== JSON.stringify(split))
      changes.push({ id: a.id, appNo: a.appNo, marks, absent: e.absent, split, before });
  }
  if (Object.keys(errors).length) return { ok: false, error: subjects.length ? "subjectMarks" : "marks", errors };
  if (changes.length === 0) return { ok: true };
  await sdb.$transaction(async (tx) => {
    for (const c of changes)
      await tx.admissionApplication.update({ where: { id: c.id }, data: { examMarks: c.marks, examAbsent: c.absent, examSubjectMarks: c.split ?? Prisma.DbNull } });
    if (seat.selectedAt) await clearRun(tx, seatId);
    await tx.auditLog.create({
      data: {
        schoolId, userId: actorId, action: "MARKS", entity: "AdmissionSeat", entityId: String(seatId),
        before: Object.fromEntries(changes.map((c) => [c.appNo, shown(c.before.marks, c.before.absent, c.before.split)])),
        after: Object.fromEntries(changes.map((c) => [c.appNo, shown(c.marks, c.absent, c.split)])),
      },
    });
  }, { timeout: 60_000 });
  return { ok: true };
}

// ── Running the choice ─────────────────────────────────────────────────

type RunTx = { admissionApplication: Pick<SchoolDb["admissionApplication"], "updateMany">; admissionSeat: Pick<SchoolDb["admissionSeat"], "update"> };
async function clearRun(tx: RunTx, seatId: number) {
  await tx.admissionApplication.updateMany({ where: { seatId, status: { in: CHOSEN } }, data: { status: "PAID", meritPos: null, selectedVia: null } });
  await tx.admissionSeat.update({ where: { id: seatId }, data: { selectedAt: null, lotterySeed: null } });
}

const scoreOf = (how: AdmissionSelection, a: { sscGpa: { toString(): string } | null; examMarks: { toString(): string } | null; examAbsent: boolean }) =>
  how === "MERIT" ? (a.sscGpa === null ? null : Number(a.sscGpa.toString())) : how === "EXAM" ? (a.examAbsent || a.examMarks === null ? null : Number(a.examMarks.toString())) : null;

/** Make (or make again) the lists. `waitlist`: how many after the seats wait for a place. */
export async function runSelection(sdb: SchoolDb, schoolId: number, seatId: number, waitlist: number, actorId: number, now = new Date()): Promise<Result & { counts?: Record<string, number> }> {
  const seat = await findSeat(sdb, seatId);
  if (!seat) return { ok: false, error: "notFound" };
  if (seat.resultAt) return { ok: false, error: "published" };
  if (!closedFor(seat, now)) return { ok: false, error: "stillOpen" };
  if (!Number.isInteger(waitlist) || waitlist < 0 || waitlist > WAITLIST_MAX) return { ok: false, error: "waitlist" };
  const apps = await sdb.admissionApplication.findMany({ where: { seatId, status: { in: IN_RUN } }, select: { id: true, appNo: true, sscGpa: true, examMarks: true, examAbsent: true, quota: true, quotaRefused: true, twinAppNo: true } });
  if (apps.length === 0) return { ok: false, error: "nobody" };
  if (seat.selection === "EXAM") {
    const missing = apps.filter((a) => !a.examAbsent && a.examMarks === null).length;
    if (missing) return { ok: false, error: `marksMissing:${missing}` };
  }
  const seed = seat.selection === "LOTTERY" ? randomBytes(8).toString("hex") : null;
  // T10.5: the circular's quotas (a refused claim counts as none) and twins
  const rules = readQuotas((await sdb.admissionCircular.findUniqueOrThrow({ where: { id: seat.circularId }, select: { quotas: true } })).quotas);
  const quotaSeatsHere = quotaSeats(seat.seats, rules);
  const ranked = choose(
    seat.selection,
    apps.map((a) => ({ id: a.id, appNo: a.appNo, score: scoreOf(seat.selection, a), quota: a.quotaRefused ? null : a.quota, twin: a.twinAppNo })),
    seat.seats, waitlist, seed ?? "",
    { quotas: quotaSeatsHere, twins: rules.twins },
  );
  const counts = { SELECTED: 0, WAITING: 0, NOT_SELECTED: 0 };
  for (const r of ranked) counts[r.result]++;
  await sdb.$transaction(async (tx) => {
    for (const r of ranked) await tx.admissionApplication.update({ where: { id: r.id }, data: { status: r.result, meritPos: r.pos, selectedVia: r.result === "SELECTED" ? (r.via ?? null) : null } });
    await tx.admissionSeat.update({ where: { id: seatId }, data: { selectedAt: now, lotterySeed: seed } });
    await tx.auditLog.create({
      data: {
        schoolId, userId: actorId, action: seat.selectedAt ? "RESELECT" : "SELECT", entity: "AdmissionSeat", entityId: String(seatId),
        after: { class: seat.class.nameEn, how: seat.selection, seats: seat.seats, waitlist, ...counts, ...(seed ? { lotteryCode: seed } : {}), ...(quotasOn(rules) ? { quotas: quotaSeatsHere.map((q) => `${q.kind}:${q.seats}`).join(","), twins: rules.twins } : {}), order: ranked.filter((r) => r.pos !== null).slice(0, seat.seats + waitlist).map((r) => apps.find((a) => a.id === r.id)!.appNo).join(",") },
      },
    });
  }, { timeout: 120_000 });
  return { ok: true, counts };
}

/** Take a run back (before publishing): everyone accepted again, no lists. */
export async function undoSelection(sdb: SchoolDb, schoolId: number, seatId: number, actorId: number): Promise<Result> {
  const seat = await findSeat(sdb, seatId);
  if (!seat) return { ok: false, error: "notFound" };
  if (seat.resultAt) return { ok: false, error: "published" };
  if (!seat.selectedAt) return { ok: false, error: "notRun" };
  await sdb.$transaction(async (tx) => {
    await clearRun(tx, seatId);
    await audit(tx, { schoolId, userId: actorId, action: "UNSELECT", entity: "AdmissionSeat", entityId: seatId, after: { class: seat.class.nameEn } });
  });
  return { ok: true };
}

// ── Publishing, and after ──────────────────────────────────────────────

export type ResultNotice = { applicationId: number; appNo: string; phone: string; result: "SELECTED" | "WAITING" | "NOT_SELECTED"; place: number | null; admitBy: string | null };

/** Show the result to parents; the lists are fixed from now on. Returns who to tell. */
export async function publishResult(sdb: SchoolDb, schoolId: number, seatId: number, note: string, actorId: number, now = new Date(), admitBy: string | null = null): Promise<Result & { notices?: ResultNotice[]; className?: { nameBn: string; nameEn: string } }> {
  const seat = await findSeat(sdb, seatId);
  if (!seat) return { ok: false, error: "notFound" };
  if (seat.resultAt) return { ok: false, error: "published" };
  if (!seat.selectedAt) return { ok: false, error: "notRun" };
  const apps = await sdb.admissionApplication.findMany({ where: { seatId, status: { in: CHOSEN } }, orderBy: { meritPos: { sort: "asc", nulls: "last" } }, select: { id: true, appNo: true, phone: true, status: true, meritPos: true } });
  await sdb.$transaction(async (tx) => {
    // only once: a second click finds it published
    const took = await tx.admissionSeat.updateMany({ where: { id: seatId, resultAt: null }, data: { resultAt: now, resultNote: note || null, admitBy: admitBy ? dateOnly(admitBy) : null } });
    if (took.count !== 1) throw new Error("published twice");
    if (admitBy) await tx.admissionApplication.updateMany({ where: { seatId, status: "SELECTED" }, data: { admitBy: dateOnly(admitBy) } });
    await audit(tx, { schoolId, userId: actorId, action: "PUBLISH", entity: "AdmissionSeat", entityId: seatId, after: { class: seat.class.nameEn, note: note || null, admitBy } });
  });
  let waitingPlace = 0;
  const notices = apps.map((a): ResultNotice => ({
    applicationId: a.id, appNo: a.appNo, phone: a.phone, result: a.status as ResultNotice["result"],
    place: a.status === "WAITING" ? ++waitingPlace : null,
    admitBy: a.status === "SELECTED" ? admitBy : null,
  }));
  return { ok: true, notices, className: { nameBn: seat.class.nameBn, nameEn: seat.class.nameEn } };
}

/** A chosen child who didn't come (or gave up the seat): off the list, with a reason the parent sees. */
export async function cancelSelected(sdb: SchoolDb, schoolId: number, applicationId: number, reason: string, actorId: number, now = new Date()): Promise<Result> {
  const a = await sdb.admissionApplication.findUnique({ where: { id: applicationId }, select: { id: true, appNo: true, status: true, seat: { select: { resultAt: true } } } });
  if (!a) return { ok: false, error: "notFound" };
  if (!a.seat.resultAt) return { ok: false, error: "notPublished" };
  if (a.status !== "SELECTED" && a.status !== "WAITING") return { ok: false, error: "notChosen" };
  if (!reason) return { ok: false, error: "reason" };
  await sdb.$transaction(async (tx) => {
    await tx.admissionApplication.update({ where: { id: a.id }, data: { status: "NOT_SELECTED", decisionNote: reason, decidedById: actorId, decidedAt: now } });
    await audit(tx, { schoolId, userId: actorId, action: "UPDATE", entity: "AdmissionApplication", entityId: a.id, before: { status: a.status }, after: { status: "NOT_SELECTED", app: a.appNo, reason } });
  });
  return { ok: true };
}

/** The first child still waiting gets a seat. Returns them, to tell them. */
export async function callNextWaiting(sdb: SchoolDb, schoolId: number, seatId: number, actorId: number, now = new Date(), admitBy: string | null = null): Promise<Result & { called?: { applicationId: number; appNo: string; phone: string; admitBy: string | null } }> {
  const seat = await findSeat(sdb, seatId);
  if (!seat) return { ok: false, error: "notFound" };
  if (!seat.resultAt) return { ok: false, error: "notPublished" };
  const next = await sdb.admissionApplication.findFirst({ where: { seatId, status: "WAITING" }, orderBy: { meritPos: "asc" }, select: { id: true, appNo: true, phone: true } });
  if (!next) return { ok: false, error: "nobodyWaiting" };
  const took = await sdb.$transaction(async (tx) => {
    const r = await tx.admissionApplication.updateMany({ where: { id: next.id, status: "WAITING" }, data: { status: "SELECTED", decidedById: actorId, decidedAt: now, admitBy: admitBy ? dateOnly(admitBy) : null } });
    if (r.count === 1) await audit(tx, { schoolId, userId: actorId, action: "CALL", entity: "AdmissionApplication", entityId: next.id, before: { status: "WAITING" }, after: { status: "SELECTED", app: next.appNo, admitBy } });
    return r.count === 1;
  });
  if (!took) return { ok: false, error: "nobodyWaiting" };
  return { ok: true, called: { applicationId: next.id, appNo: next.appNo, phone: next.phone, admitBy } };
}

// ── The last day to get admitted (T10.2) ───────────────────────────────

/**
 * The class's last day, after publishing. The chosen still on the class's day (or with none) move
 * with it; a child called from the waiting list keeps their own.
 */
export async function setSeatAdmitBy(sdb: SchoolDb, schoolId: number, seatId: number, admitBy: string | null, actorId: number): Promise<Result & { moved?: number }> {
  const seat = await findSeat(sdb, seatId);
  if (!seat) return { ok: false, error: "notFound" };
  if (!seat.resultAt) return { ok: false, error: "notPublished" };
  const was = seat.admitBy && ymdOf(seat.admitBy);
  if (was === admitBy) return { ok: true, moved: 0 };
  const moved = await sdb.$transaction(async (tx) => {
    await tx.admissionSeat.update({ where: { id: seatId }, data: { admitBy: admitBy ? dateOnly(admitBy) : null } });
    const r = await tx.admissionApplication.updateMany({
      where: { seatId, status: "SELECTED", studentId: null, OR: [{ admitBy: null }, ...(was ? [{ admitBy: dateOnly(was) }] : [])] },
      data: { admitBy: admitBy ? dateOnly(admitBy) : null },
    });
    await audit(tx, { schoolId, userId: actorId, action: "UPDATE", entity: "AdmissionSeat", entityId: seatId, before: { admitBy: was }, after: { class: seat.class.nameEn, admitBy } });
    return r.count;
  });
  return { ok: true, moved };
}

export type Called = { applicationId: number; appNo: string; phone: string; admitBy: string | null };

/**
 * The chosen past their last day and not admitted: off the list (NOT_SELECTED, `note` shown to
 * the parent), and as many from the waiting list called in their place, with `calledBy` as
 * their own last day. One transaction; returns who was called, to tell them.
 */
export async function lapseAndCall(sdb: SchoolDb, schoolId: number, seatId: number, note: string, calledBy: string, actorId: number, today: string, now = new Date()): Promise<Result & { lapsed?: number; called?: Called[] }> {
  const seat = await findSeat(sdb, seatId);
  if (!seat) return { ok: false, error: "notFound" };
  if (!seat.resultAt) return { ok: false, error: "notPublished" };
  const chosen = await sdb.admissionApplication.findMany({ where: { seatId, status: "SELECTED" }, select: { id: true, appNo: true, status: true, admitBy: true, studentId: true, confirmedAt: true } });
  const gone = lapsed(chosen.map((a) => ({ ...a, admitBy: a.admitBy && ymdOf(a.admitBy) })), today);
  if (gone.length === 0) return { ok: false, error: "noneLapsed" };
  const waiting = await sdb.admissionApplication.findMany({ where: { seatId, status: "WAITING" }, orderBy: { meritPos: "asc" }, take: gone.length, select: { id: true, appNo: true, phone: true } });
  await sdb.$transaction(async (tx) => {
    const off = await tx.admissionApplication.updateMany({ where: { id: { in: gone.map((a) => a.id) }, status: "SELECTED", studentId: null, confirmedAt: null }, data: { status: "NOT_SELECTED", decisionNote: note, lapsedAt: now, decidedById: actorId, decidedAt: now } });
    if (off.count !== gone.length) throw new Error("changed meanwhile");
    for (const w of waiting) {
      const r = await tx.admissionApplication.updateMany({ where: { id: w.id, status: "WAITING" }, data: { status: "SELECTED", admitBy: dateOnly(calledBy), decidedById: actorId, decidedAt: now } });
      if (r.count !== 1) throw new Error("changed meanwhile");
    }
    await audit(tx, {
      schoolId, userId: actorId, action: "LAPSE", entity: "AdmissionSeat", entityId: seatId,
      after: { class: seat.class.nameEn, lapsed: gone.map((a) => a.appNo), called: waiting.map((w) => w.appNo), calledBy },
    });
  });
  return { ok: true, lapsed: gone.length, called: waiting.map((w) => ({ applicationId: w.id, appNo: w.appNo, phone: w.phone, admitBy: calledBy })) };
}

// ── Admitting the chosen ───────────────────────────────────────────────

const admitSelect = {
  id: true, appNo: true, circularId: true, seatId: true, status: true, studentId: true, nameBn: true, nameEn: true, dateOfBirth: true, gender: true, religion: true, birthRegNo: true,
  prevSchool: true, fatherName: true, motherName: true, guardianRelation: true, phone: true, address: true, permanentAddress: true, groupId: true,
  presentPlace: true, permanentPlace: true, electiveSubjectIds: true, optionalSubjectId: true,
  fatherNameEn: true, fatherPhone: true, fatherNid: true, fatherOccupation: true, fatherDead: true,
  motherNameEn: true, motherPhone: true, motherNid: true, motherOccupation: true, motherDead: true, guardianName: true, guardianLabel: true, guardianNid: true, guardianOccupation: true,
  seat: { select: { classId: true, resultAt: true, circular: { select: { sessionId: true } } } },
} as const;
type ForAdmit = NonNullable<Awaited<ReturnType<typeof applicationForAdmit>>>;

/** A chosen child's application, for the admission form (only SELECTED, published, not yet admitted). */
export async function applicationForAdmit(sdb: SchoolDb, applicationId: number) {
  const a = await sdb.admissionApplication.findUnique({ where: { id: applicationId }, select: admitSelect });
  return a && a.status === "SELECTED" && a.seat.resultAt && a.studentId === null ? a : null;
}

/** The guardian the application names: the father, the mother, or (newer forms) someone else by name; an older OTHER needs the form. */
const parentOf = (a: ForAdmit) => (a.guardianRelation === "FATHER" ? a.fatherName : a.guardianRelation === "MOTHER" ? a.motherName : a.guardianName);

type GuardianRow = { relation: "FATHER" | "MOTHER" | "OTHER"; relationLabel: string; name: string; phone: string; nid: string; occupation: string; isPrimary: boolean };

/**
 * The guardians an application gives: the guardian first (gets SMS), then a living parent who
 * isn't the guardian and wrote their own mobile. A parent's NID and work go with their row.
 */
export function applicationGuardians(a: ForAdmit): GuardianRow[] {
  const name = parentOf(a);
  if (!name) return [];
  const parent = (rel: "FATHER" | "MOTHER") =>
    rel === "FATHER" ? { nid: a.fatherNid ?? "", occupation: a.fatherOccupation ?? "" } : { nid: a.motherNid ?? "", occupation: a.motherOccupation ?? "" };
  const rel = a.guardianRelation;
  const rows: GuardianRow[] = [
    { relation: rel, relationLabel: rel === "OTHER" ? (a.guardianLabel ?? "") : "", name, phone: a.phone, ...(rel === "OTHER" ? { nid: a.guardianNid ?? "", occupation: a.guardianOccupation ?? "" } : parent(rel)), isPrimary: true },
  ];
  for (const r of ["FATHER", "MOTHER"] as const) {
    const phone = r === "FATHER" ? a.fatherPhone : a.motherPhone;
    const dead = r === "FATHER" ? a.fatherDead : a.motherDead;
    if (r === rel || dead || !phone || rows.some((x) => x.phone === phone)) continue;
    rows.push({ relation: r, relationLabel: "", name: r === "FATHER" ? a.fatherName : a.motherName, phone, ...parent(r), isPrimary: false });
  }
  return rows;
}

/** The parents as the student keeps them (StudentInput's parent fields). */
const studentParents = (a: ForAdmit) => ({
  fatherName: a.fatherName, motherName: a.motherName, fatherNameEn: a.fatherNameEn ?? "", motherNameEn: a.motherNameEn ?? "",
  fatherNid: a.fatherNid ?? "", motherNid: a.motherNid ?? "", fatherOccupation: a.fatherOccupation ?? "", motherOccupation: a.motherOccupation ?? "",
  fatherDead: a.fatherDead, motherDead: a.motherDead,
});

/** A saved place (numbers) as the form's text parts, for the schema to check again; null when none. */
const asForm = (v: unknown) =>
  v && typeof v === "object" ? Object.fromEntries(Object.entries(v as Record<string, unknown>).map(([k, x]) => [k, x === null || x === undefined ? "" : String(x)])) : null;

/** The admission form's starting values from an application (the office form's own field names). */
export function admitFormValues(a: ForAdmit, sectionId: number | null, today: string): Record<string, string | string[]> {
  const p = studentParents(a);
  const place = (side: "present" | "permanent", v: unknown) =>
    v && typeof v === "object" ? Object.fromEntries(Object.entries(v as Record<string, unknown>).map(([k, x]) => [`student.${side}.${k}`, x === null || x === undefined ? "" : String(x)])) : {};
  const values: Record<string, string | string[]> = {
    "student.nameBn": a.nameBn, "student.nameEn": a.nameEn, "student.dateOfBirth": a.dateOfBirth.toISOString().slice(0, 10),
    "student.gender": a.gender, "student.religion": a.religion, "student.birthRegNo": a.birthRegNo,
    "student.presentAddress": a.address, "student.permanentAddress": a.permanentAddress ?? "", "student.sameAddress": a.permanentAddress ? "" : "on",
    ...place("present", a.presentPlace), ...(a.permanentAddress ? place("permanent", a.permanentPlace) : {}),
    "student.previousSchool": a.prevSchool ?? "", "student.admissionDate": today,
    "student.fatherName": p.fatherName, "student.motherName": p.motherName, "student.fatherNameEn": p.fatherNameEn, "student.motherNameEn": p.motherNameEn,
    "student.fatherNid": p.fatherNid, "student.motherNid": p.motherNid, "student.fatherOccupation": p.fatherOccupation, "student.motherOccupation": p.motherOccupation,
    "student.fatherDead": p.fatherDead ? "on" : "", "student.motherDead": p.motherDead ? "on" : "",
    "enrollment.sessionId": String(a.seat.circular.sessionId), "enrollment.sectionId": sectionId ? String(sectionId) : "", "enrollment.groupId": a.groupId ? String(a.groupId) : "",
    // T10.11: the subjects chosen on the application (or as the office changed them), ticked already
    "enrollment.electiveSubjectIds": readSubjectIds(a.electiveSubjectIds).map(String),
    "enrollment.optionalSubjectId": a.optionalSubjectId ? String(a.optionalSubjectId) : "",
    // who the guardian is: the parent's own mobile is the guardian's; someone else gets their boxes
    guardianWho: a.guardianRelation,
    "student.fatherPhone": a.guardianRelation === "FATHER" ? a.phone : (a.fatherPhone ?? ""),
    "student.motherPhone": a.guardianRelation === "MOTHER" ? a.phone : (a.motherPhone ?? ""),
  };
  if (a.guardianRelation === "OTHER") Object.assign(values, { "other.name": a.guardianName ?? "", "other.relationLabel": a.guardianLabel ?? "", "other.phone": a.phone, "other.nid": a.guardianNid ?? "", "other.occupation": a.guardianOccupation ?? "" });
  return values;
}

// receiptId: the receipt made from an admission fee paid online (T10.3), to tell the guardian
export type AdmitOutcome = { applicationId: number; appNo: string; ok: true; studentCode: string; receiptId?: number | null } | { applicationId: number; appNo: string; ok: false; error: string };

/**
 * Admit the chosen children of a class into one section, in merit order, rolls after the
 * section's last, each in the subjects chosen on the application (T10.11). A child who doesn't fit
 * (another group's section, subjects that no longer fit the rules, a guardian
 * other than a parent, the plan's limit …) is left for the admission form, with the reason.
 */
export async function admitSelected(sdb: SchoolDb, schoolId: number, seatId: number, sectionId: number, actorId: number, now = new Date()): Promise<Result & { outcomes?: AdmitOutcome[] }> {
  const seat = await findSeat(sdb, seatId);
  if (!seat) return { ok: false, error: "notFound" };
  if (!seat.resultAt) return { ok: false, error: "notPublished" };
  const section = await sdb.section.findUnique({ where: { id: sectionId }, select: { id: true, classId: true } });
  if (!section || section.classId !== seat.classId) return { ok: false, error: "section" };
  const apps = await sdb.admissionApplication.findMany({ where: { seatId, status: "SELECTED", studentId: null }, orderBy: { meritPos: "asc" }, select: admitSelect });
  if (apps.length === 0) return { ok: false, error: "nobodyToAdmit" };
  const today = toDhakaYmd(now);
  const outcomes: AdmitOutcome[] = [];
  for (const a of apps) {
    const guardians = applicationGuardians(a);
    if (guardians.length === 0) {
      outcomes.push({ applicationId: a.id, appNo: a.appNo, ok: false, error: "guardianForm" });
      continue;
    }
    const last = await sdb.enrollment.aggregate({ where: { sessionId: seat.circular.sessionId, sectionId }, _max: { roll: true } });
    const input = AdmissionInput.safeParse({
      student: {
        nameBn: a.nameBn, nameEn: a.nameEn, dateOfBirth: a.dateOfBirth.toISOString().slice(0, 10), gender: a.gender, religion: a.religion, bloodGroup: "",
        birthRegNo: a.birthRegNo, presentAddress: a.address, permanentAddress: a.permanentAddress ?? "", sameAddress: !a.permanentAddress, previousSchool: a.prevSchool ?? "", admissionDate: today,
        present: asForm(a.presentPlace), permanent: a.permanentAddress ? asForm(a.permanentPlace) : null,
        ...studentParents(a),
      },
      guardians,
      // T10.11: in the subjects chosen on the application; if they no longer fit the class's rules (the
      // setup changed, or none were asked), the admission check says why and the child is left for the form
      enrollment: {
        sessionId: seat.circular.sessionId, sectionId, roll: (last._max.roll ?? 0) + 1, groupId: a.groupId ?? "",
        electiveSubjectIds: readSubjectIds(a.electiveSubjectIds).map(String), optionalSubjectId: a.optionalSubjectId ? String(a.optionalSubjectId) : "",
      },
    });
    if (!input.success) {
      outcomes.push({ applicationId: a.id, appNo: a.appNo, ok: false, error: input.error.issues[0]?.message ?? "form" });
      continue;
    }
    // T10.4: the originals of the class's required papers must have been seen
    const missing = await docsNotSeen(sdb, a.id);
    if (missing.length) {
      outcomes.push({ applicationId: a.id, appNo: a.appNo, ok: false, error: `docsNotSeen:${missing.length}` });
      continue;
    }
    // the office chose them: the age warnings were the circular's own limits
    const r = await admitStudent(sdb, schoolId, input.data, actorId, { acceptWarnings: true, now, applicationId: a.id });
    if (r.ok) {
      const fee = await settleAdmissionFee(sdb, schoolId, a.id, actorId, now);
      outcomes.push({ applicationId: a.id, appNo: a.appNo, ok: true, studentCode: r.studentCode, receiptId: fee.ok ? fee.paymentId : null });
    }
    else {
      const code = Object.values(r.errors)[0] ?? "form";
      outcomes.push({ applicationId: a.id, appNo: a.appNo, ok: false, error: code });
      if (code.startsWith("planLimit") || code.startsWith("sectionFull")) break; // the rest would fail the same way
    }
  }
  return { ok: true, outcomes };
}

// ── The website ────────────────────────────────────────────────────────

/** A class's published result: the merit list and the waiting list (number and name only). */
export async function publicResult(sdb: SchoolDb, circularId: number, seatId: number) {
  const seat = await sdb.admissionSeat.findFirst({
    where: { id: seatId, circularId, resultAt: { not: null }, circular: { publishedAt: { not: null } } },
    select: { id: true, seats: true, selection: true, lotterySeed: true, resultAt: true, resultNote: true, class: { select: { nameBn: true, nameEn: true } }, circular: { select: { id: true, title: true, session: { select: { name: true } } } } },
  });
  if (!seat) return null;
  const rows = await sdb.admissionApplication.findMany({
    where: { seatId, status: { in: ["SELECTED", "WAITING", "ADMITTED"] } },
    orderBy: { meritPos: "asc" },
    select: { appNo: true, nameBn: true, nameEn: true, status: true, meritPos: true },
  });
  return { seat, chosen: rows.filter((r) => r.status !== "WAITING"), waiting: rows.filter((r) => r.status === "WAITING") };
}

/** Classes of a circular whose result is out (links on the circular's page). */
export const publishedResults = (sdb: SchoolDb, circularId: number) =>
  sdb.admissionSeat.findMany({ where: { circularId, resultAt: { not: null } }, select: { id: true, class: { select: { nameBn: true, nameEn: true } } }, orderBy: { class: { order: "asc" } } });
