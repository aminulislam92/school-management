// The admission test of an EXAM class (after T6.11): when and where it is, a test roll for each
// accepted child, and the admit cards (প্রবেশপত্র) — printed by the office for the whole class,
// or downloaded by the parent from their copy. Always `sdb`.
//
// Rolls go in the order the applications came (application number), 1, 2, 3 …; giving them again
// only numbers those accepted since, after the last one, so a printed card never changes.
import "server-only";
import { Prisma, type ApplicationStatus } from "@prisma/client";
import { audit } from "@/server/audit";
import type { SchoolDb } from "@/server/db/school-db";
import { fileDataUri } from "@/server/storage/data-uri";
import { parseRooms } from "@/server/services/seat-plan";
import { capacity, parseExamSubjects, placeRolls, readExamSubjects, readRooms, type Place } from "@/server/services/admission-exam-plan";
import type { ExamScheduleInput } from "./admission-schema";

type Result = { ok: true } | { ok: false; error: string };
/** Who sits the test: accepted, or already placed by a draft run (before publishing). */
const SITTING: ApplicationStatus[] = ["PAID", "SELECTED", "WAITING", "NOT_SELECTED"];
/** One PDF holds at most this many cards (2 per page). */
export const EXAM_CARD_LIMIT = 600;

const testSeat = (sdb: SchoolDb, seatId: number) =>
  sdb.admissionSeat.findUnique({ where: { id: seatId }, select: { id: true, selection: true, resultAt: true, examAt: true, examPlace: true, examNote: true, examRooms: true, examSubjects: true } });

/** The test's date, time and place (and rules). EXAM classes, before the result is out. */
export async function saveExamSchedule(sdb: SchoolDb, schoolId: number, seatId: number, input: ExamScheduleInput, actorId: number): Promise<Result> {
  const seat = await testSeat(sdb, seatId);
  if (!seat) return { ok: false, error: "notFound" };
  if (seat.selection !== "EXAM") return { ok: false, error: "notExam" };
  if (seat.resultAt) return { ok: false, error: "published" };
  await sdb.$transaction(async (tx) => {
    await tx.admissionSeat.update({ where: { id: seatId }, data: input });
    await audit(tx, {
      schoolId, userId: actorId, action: "UPDATE", entity: "AdmissionSeat", entityId: String(seatId),
      before: { examAt: seat.examAt?.toISOString() ?? null, examPlace: seat.examPlace, examNote: seat.examNote },
      after: { examAt: input.examAt.toISOString(), examPlace: input.examPlace, examNote: input.examNote },
    });
  });
  return { ok: true };
}

/** Test rolls for the accepted children who have none yet, after the highest given. */
export async function giveExamRolls(sdb: SchoolDb, schoolId: number, seatId: number, actorId: number): Promise<Result & { given?: number; from?: number; to?: number }> {
  const seat = await testSeat(sdb, seatId);
  if (!seat) return { ok: false, error: "notFound" };
  if (seat.selection !== "EXAM") return { ok: false, error: "notExam" };
  if (seat.resultAt) return { ok: false, error: "published" };
  return sdb.$transaction(async (tx) => {
    const top = await tx.admissionApplication.aggregate({ where: { seatId }, _max: { examRoll: true } });
    const waiting = await tx.admissionApplication.findMany({ where: { seatId, status: { in: SITTING }, examRoll: null }, orderBy: { appNo: "asc" }, select: { id: true } });
    if (waiting.length === 0) return { ok: false as const, error: "noneToRoll" };
    const from = (top._max.examRoll ?? 0) + 1;
    for (const [i, a] of waiting.entries()) await tx.admissionApplication.update({ where: { id: a.id }, data: { examRoll: from + i } });
    const to = from + waiting.length - 1;
    await audit(tx, { schoolId, userId: actorId, action: "UPDATE", entity: "AdmissionSeat", entityId: String(seatId), before: { rolls: null }, after: { rolls: `${from}-${to}` } });
    return { ok: true as const, given: waiting.length, from, to };
  }, { timeout: 60_000 });
}

/** The test as the parent and the cards see it: null until the office has set it and given this child a roll. */
export const examReady = (seat: { selection: string; examAt: Date | null }, a: { status: string; examRoll: number | null }) =>
  seat.selection === "EXAM" && !!seat.examAt && a.examRoll !== null && (SITTING as string[]).includes(a.status);

/**
 * Everything on the admit cards of a class (every child with a roll, by roll), or of one
 * application (`applicationId`); null when there is nothing to print.
 */
export async function examCardData(sdb: SchoolDb, seatId: number, applicationId?: number) {
  const seat = await sdb.admissionSeat.findUnique({
    where: { id: seatId },
    select: {
      selection: true, examAt: true, examPlace: true, examNote: true, examRooms: true,
      class: { select: { nameBn: true, nameEn: true } },
      circular: { select: { title: true, session: { select: { name: true } } } },
    },
  });
  if (!seat || seat.selection !== "EXAM" || !seat.examAt) return null;
  const apps = await sdb.admissionApplication.findMany({
    where: { seatId, examRoll: { not: null }, status: { in: SITTING }, ...(applicationId ? { id: applicationId } : {}) },
    orderBy: { examRoll: "asc" },
    take: EXAM_CARD_LIMIT,
    select: { id: true, appNo: true, examRoll: true, nameBn: true, nameEn: true, fatherName: true, motherName: true, photoKey: true, group: { select: { nameBn: true, nameEn: true } } },
  });
  if (apps.length === 0) return null;
  const places = await seatPlaces(sdb, seatId, readRooms(seat.examRooms));
  // sdb limits School to this school's own row
  const school = await sdb.school.findFirstOrThrow({ select: { nameBn: true, nameEn: true, eiin: true, addressLine: true, upazila: true, district: true, logoUrl: true, signatureUrl: true } });
  const [logo, signature, photos] = await Promise.all([
    fileDataUri(school.logoUrl),
    fileDataUri(school.signatureUrl),
    Promise.all(apps.map((a) => fileDataUri(a.photoKey))),
  ]);
  return {
    school: { nameBn: school.nameBn, nameEn: school.nameEn, eiin: school.eiin, address: [school.addressLine, school.upazila, school.district].filter(Boolean).join(", "), logo, signature },
    title: seat.circular.title,
    session: seat.circular.session.name,
    class: seat.class,
    exam: { at: seat.examAt, place: seat.examPlace ?? "", rules: (seat.examNote ?? "").split("\n").filter(Boolean) },
    cards: apps.map((a, i) => ({ appNo: a.appNo, roll: a.examRoll!, place: places.get(a.examRoll!) ?? null, nameBn: a.nameBn, nameEn: a.nameEn, fatherName: a.fatherName, motherName: a.motherName, group: a.group, photo: photos[i] })),
  };
}
export type ExamCardData = NonNullable<Awaited<ReturnType<typeof examCardData>>>;

// ── T10.7: rooms, the seat plan, the subjects ──────────────────────────

/** Where every roll of the class sits (every roll given, whatever the child's status now, so places never move). */
export async function seatPlaces(sdb: SchoolDb, seatId: number, rooms: ReturnType<typeof readRooms>) {
  if (rooms.length === 0) return { get: (): Place | undefined => undefined, short: 0, rolled: 0 };
  const rolled = await sdb.admissionApplication.findMany({ where: { seatId, examRoll: { not: null } }, select: { examRoll: true } });
  const { places, short } = placeRolls(rolled.map((a) => a.examRoll!), rooms);
  return { get: (roll: number) => places.get(roll), short, rolled: rolled.length };
}

/**
 * The test's rooms, typed "name, seats" one per line (empty = no seat plan). Refused when the
 * rolls already given don't fit: `short:n` = how many seats are missing.
 */
export async function saveExamRooms(sdb: SchoolDb, schoolId: number, seatId: number, text: string, actorId: number): Promise<Result & { line?: number }> {
  const seat = await testSeat(sdb, seatId);
  if (!seat) return { ok: false, error: "notFound" };
  if (seat.selection !== "EXAM") return { ok: false, error: "notExam" };
  if (seat.resultAt) return { ok: false, error: "published" };
  let rooms: ReturnType<typeof readRooms> = [];
  if (text.trim() !== "") {
    const p = parseRooms(text);
    if (!p.ok) return { ok: false, error: `rooms.${p.error}`, line: p.line };
    rooms = p.rooms;
    const rolled = await sdb.admissionApplication.count({ where: { seatId, examRoll: { not: null } } });
    if (rolled > capacity(rooms)) return { ok: false, error: `roomsShort:${rolled - capacity(rooms)}` };
  }
  const before = readRooms(seat.examRooms);
  await sdb.$transaction(async (tx) => {
    await tx.admissionSeat.update({ where: { id: seatId }, data: { examRooms: rooms.length ? rooms : Prisma.DbNull } });
    await audit(tx, {
      schoolId, userId: actorId, action: "UPDATE", entity: "AdmissionSeat", entityId: String(seatId),
      before: { examRooms: before.map((r) => `${r.name} (${r.seats})`).join(", ") || null },
      after: { examRooms: rooms.map((r) => `${r.name} (${r.seats})`).join(", ") || null },
    });
  });
  return { ok: true };
}

/**
 * The test's subjects, "name, full marks" one per line (empty = the total only). Not once any
 * child has marks: the office clears them first, so no total was made from other subjects.
 */
export async function saveExamSubjects(sdb: SchoolDb, schoolId: number, seatId: number, text: string, actorId: number): Promise<Result & { line?: number }> {
  const seat = await testSeat(sdb, seatId);
  if (!seat) return { ok: false, error: "notFound" };
  if (seat.selection !== "EXAM") return { ok: false, error: "notExam" };
  if (seat.resultAt) return { ok: false, error: "published" };
  const p = parseExamSubjects(text);
  if (!p.ok) return { ok: false, error: `subjects.${p.error}`, line: p.line };
  const before = readExamSubjects(seat.examSubjects);
  const same = JSON.stringify(before) === JSON.stringify(p.subjects);
  if (same) return { ok: true };
  const marked = await sdb.admissionApplication.count({ where: { seatId, examMarks: { not: null } } });
  if (marked > 0) return { ok: false, error: `marksGiven:${marked}` };
  await sdb.$transaction(async (tx) => {
    await tx.admissionSeat.update({ where: { id: seatId }, data: { examSubjects: p.subjects.length ? p.subjects : Prisma.DbNull } });
    await tx.admissionApplication.updateMany({ where: { seatId }, data: { examSubjectMarks: Prisma.DbNull } });
    await audit(tx, {
      schoolId, userId: actorId, action: "UPDATE", entity: "AdmissionSeat", entityId: String(seatId),
      before: { examSubjects: before.map((s) => `${s.name} (${s.full})`).join(", ") || null },
      after: { examSubjects: p.subjects.map((s) => `${s.name} (${s.full})`).join(", ") || null },
    });
  });
  return { ok: true };
}

/** One PDF holds at most this many rows (seat plan or attendance sheet). */
export const SEAT_PLAN_LIMIT = 3000;

/**
 * The seat plan and the attendance sheet of a class: its rooms, and in each the children who
 * sit the test, by seat. null when there are no rooms or no rolls.
 */
export async function examSeatPlanData(sdb: SchoolDb, seatId: number) {
  const seat = await sdb.admissionSeat.findUnique({
    where: { id: seatId },
    select: {
      selection: true, examAt: true, examPlace: true, examRooms: true, examSubjects: true,
      class: { select: { nameBn: true, nameEn: true } },
      circular: { select: { title: true, session: { select: { name: true } } } },
    },
  });
  if (!seat || seat.selection !== "EXAM" || !seat.examAt) return null;
  const rooms = readRooms(seat.examRooms);
  if (rooms.length === 0) return null;
  const apps = await sdb.admissionApplication.findMany({
    where: { seatId, examRoll: { not: null }, status: { in: SITTING } },
    orderBy: { examRoll: "asc" },
    take: SEAT_PLAN_LIMIT,
    select: { appNo: true, examRoll: true, nameBn: true, nameEn: true, group: { select: { nameBn: true, nameEn: true } } },
  });
  if (apps.length === 0) return null;
  const places = await seatPlaces(sdb, seatId, rooms);
  const school = await sdb.school.findFirstOrThrow({ select: { nameBn: true, nameEn: true, eiin: true } });
  const rows = apps.map((a) => ({ appNo: a.appNo, roll: a.examRoll!, nameBn: a.nameBn, nameEn: a.nameEn, group: a.group, place: places.get(a.examRoll!) ?? null }));
  return {
    school,
    title: seat.circular.title,
    session: seat.circular.session.name,
    class: seat.class,
    exam: { at: seat.examAt, place: seat.examPlace ?? "" },
    subjects: readExamSubjects(seat.examSubjects),
    rooms,
    rows,
    short: rows.filter((r) => !r.place).length,
  };
}
export type ExamSeatPlanData = NonNullable<Awaited<ReturnType<typeof examSeatPlanData>>>;
