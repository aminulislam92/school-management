// A student leaves the school (US-3.7). Nothing is deleted:
// - Student.status → LEFT, with the day, the reason and how (T5.8a: TC to another school,
//   DROPOUT = stopped studying — no TC certificate, counted apart — or OTHER),
// - this year's enrollment → LEFT (the seat in the section is free again; the roll stays
//   used, so nobody else gets "his" roll in the same year's registers),
// - their login stops: the login check refuses a student who isn't ACTIVE, and their
//   sessionVersion is bumped, so a phone that is still logged in is logged out at once.
// A TC given by mistake can be undone the same day or later ("undo"), with the same
// seat / plan-limit checks as an admission.
// Unpaid fees: a TC is refused ("dues") unless the admin ticked that they know about them
// (`duesOk`); what was still owed is written into the TC's audit entry.
// T13.3: leaving with a TC also writes the transfer certificate to the register (in the same
// transaction: both or neither) — what it says is kept as it was, and its QR checks it.
// Taking a TC back cancels that certificate.
// T16.6 library: books still out are written into the audit entry (the TC page warns about them);
// when the school's library rule says so (tcBlocks) they stop the TC ("form": "libraryBooks:<n>").
// The library card is cancelled in the same transaction; undo makes it ACTIVE again.
// T17.2: the student's bus ride ends on the day they left (undo doesn't bring it back: the seat may be taken).
import "server-only";
import { dateOnly, toDhakaYmd, ymdOf } from "@/lib/dates";
import { audit } from "@/server/audit";
import type { SchoolDb } from "@/server/db/school-db";
import { studentDues } from "@/server/fees/student-fees";
import { studentLimit } from "./admission";
import { markCancelled, writeCertificate } from "@/server/certificates/register";
import { cancelCardForTc, restoreCardAfterUndo, tcLibraryCheck } from "@/server/library/leaving";
import { endRideForTc } from "@/server/transport/riders";
import type { TcInput } from "./leaving-schema";

export type LeavingResult = { ok: true; certificateId?: number } | { ok: false; errors: Record<string, string> };
const fail = (field: string, code: string): LeavingResult => ({ ok: false, errors: { [field]: code } });

/** The enrollment that a TC closes: the current session's, else the newest. */
const latestEnrollment = (sdb: SchoolDb, studentId: number) =>
  sdb.enrollment.findFirst({
    where: { studentId },
    orderBy: [{ session: { isCurrent: "desc" } }, { session: { startDate: "desc" } }, { id: "desc" }],
    select: {
      id: true, status: true, sessionId: true, sectionId: true, roll: true,
      section: { select: { name: true, capacity: true } }, class: { select: { nameEn: true, nameBn: true } }, group: { select: { nameBn: true, nameEn: true } }, session: { select: { name: true } },
    },
  });

export async function issueTc(sdb: SchoolDb, schoolId: number, studentId: number, input: TcInput & { duesOk?: boolean }, actorId: number, now = new Date()): Promise<LeavingResult> {
  const s = await sdb.student.findUnique({
    where: { id: studentId },
    select: { status: true, admissionDate: true, userId: true, studentCode: true, nameBn: true, nameEn: true, fatherName: true, motherName: true, fatherNameEn: true, motherNameEn: true, dateOfBirth: true },
  });
  if (!s) return fail("form", "notFound");
  if (s.status !== "ACTIVE") return fail("form", "notActive");
  if (input.leftOn > toDhakaYmd(now)) return fail("leftOn", "future");
  if (input.leftOn < ymdOf(s.admissionDate)) return fail("leftOn", "beforeAdmission");
  const dues = await studentDues(sdb, studentId);
  const owes = dues.due !== "0.00";
  if (owes && !input.duesOk) return fail("dues", "dues");
  const library = await tcLibraryCheck(sdb, studentId);
  if (library.blocks) return fail("form", `libraryBooks:${library.books.length}`);
  const e = await latestEnrollment(sdb, studentId);

  return sdb.$transaction(async (tx) => {
    await tx.student.update({ where: { id: studentId }, data: { status: "LEFT", leftAt: dateOnly(input.leftOn), leftReason: input.reason, leftKind: input.kind } });
    if (e?.status === "ACTIVE") await tx.enrollment.update({ where: { id: e.id }, data: { status: "LEFT" } });
    // Logs out every device the student is logged in on.
    if (s.userId) await tx.user.update({ where: { id: s.userId }, data: { sessionVersion: { increment: 1 } } });
    const card = await cancelCardForTc(tx, studentId);
    const ride = await endRideForTc(tx, studentId, input.leftOn, actorId); // T17.2: the seat is free (undo doesn't take it back)
    await audit(tx, {
      schoolId, userId: actorId, action: "TC", entity: "Student", entityId: studentId,
      before: { status: "ACTIVE" },
      after: {
        status: "LEFT", kind: input.kind, leftOn: input.leftOn, reason: input.reason, ...(e ? { class: e.class.nameEn, section: e.section.name } : {}),
        ...(owes ? { duesAtTc: dues.due, duesMonths: dues.months.map((m) => m.title).join(", ") } : {}),
        ...(card ? { libraryCardCancelled: card } : {}),
        ...(ride ? { transportEnded: ride } : {}),
        ...(library.books.length ? { libraryBooksOut: library.books.map((b) => `${b.accessionNo} ${b.title}`).join("; ").slice(0, 500) } : {}),
      },
    });
    if (input.kind !== "TC") return { ok: true as const }; // a dropout or "other" gets no certificate
    // T13.3: the transfer certificate, as it will be printed (kept even if the record changes)
    const c = await writeCertificate(tx, schoolId, {
      kind: "TC", studentId, name: s.nameBn,
      data: {
        studentCode: s.studentCode, nameBn: s.nameBn, nameEn: s.nameEn,
        fatherName: s.fatherName, motherName: s.motherName, fatherNameEn: s.fatherNameEn, motherNameEn: s.motherNameEn,
        dateOfBirth: ymdOf(s.dateOfBirth), admissionDate: ymdOf(s.admissionDate), leftOn: input.leftOn, reason: input.reason, conduct: input.conduct || null,
        class: e ? { nameBn: e.class.nameBn, nameEn: e.class.nameEn } : null, section: e?.section.name ?? null, roll: e?.roll ?? null,
        group: e?.group ? { nameBn: e.group.nameBn, nameEn: e.group.nameEn } : null, session: e?.session.name ?? null,
        duesCleared: !owes,
      },
    }, actorId, now);
    return { ok: true as const, certificateId: c.id };
  });
}

/** Takes back a TC given by mistake: the student studies again, in the same section and roll. */
export async function undoTc(sdb: SchoolDb, schoolId: number, studentId: number, actorId: number, now = new Date()): Promise<LeavingResult> {
  const s = await sdb.student.findUnique({ where: { id: studentId }, select: { status: true, leftAt: true, leftReason: true, leftKind: true } });
  if (!s) return fail("form", "notFound");
  if (s.status !== "LEFT") return fail("form", "notLeft");

  // Same limits as a new admission: the plan, and the section's seats.
  const limit = await studentLimit(sdb, now);
  if (limit.max !== null && limit.active >= limit.max) return fail("form", `planLimit:${limit.max}`);
  const e = await latestEnrollment(sdb, studentId);
  const reopen = e?.status === "LEFT";
  if (reopen && e.section.capacity) {
    const seated = await sdb.enrollment.count({ where: { sessionId: e.sessionId, sectionId: e.sectionId, status: "ACTIVE" } });
    if (seated >= e.section.capacity) return fail("form", `sectionFull:${e.section.capacity}`);
  }

  // T13.3: the TC's certificate stops being valid (cancelled, never deleted)
  const tc = await sdb.certificate.findFirst({ where: { studentId, kind: "TC", status: "ISSUED" }, orderBy: { id: "desc" }, select: { id: true, number: true } });

  await sdb.$transaction(async (tx) => {
    await tx.student.update({ where: { id: studentId }, data: { status: "ACTIVE", leftAt: null, leftReason: null, leftKind: null } });
    if (reopen) await tx.enrollment.update({ where: { id: e.id }, data: { status: "ACTIVE" } });
    if (tc) await markCancelled(tx, schoolId, tc, "টিসি ফিরিয়ে নেওয়া হয়েছে (আবার পড়ছে)", actorId, now);
    const card = await restoreCardAfterUndo(tx, studentId);
    await audit(tx, {
      schoolId, userId: actorId, action: "TC_UNDO", entity: "Student", entityId: studentId,
      before: { status: "LEFT", kind: s.leftKind, leftOn: s.leftAt ? ymdOf(s.leftAt) : null, reason: s.leftReason },
      after: { status: "ACTIVE", ...(card ? { libraryCardRestored: card } : {}) },
    });
  });
  return { ok: true };
}
