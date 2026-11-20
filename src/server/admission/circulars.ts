// Admission circulars (ADMIN / OFFICE_STAFF, T6.9). Always `sdb`. A circular is written as a
// draft with its seats per class, published (it shows on the school's website), and can be
// taken back to a draft. Once children have applied for a class, that class can't be dropped
// and its fee can't change (parents paid that amount, T6.10). Only a draft nobody applied to
// can be deleted. Every change is in the AuditLog.
import "server-only";
import type { ApplicationStatus, Prisma } from "@prisma/client";
import { dateOnly, toDhakaYmd } from "@/lib/dates";
import { audit } from "@/server/audit";
import type { SchoolDb } from "@/server/db/school-db";
import { circularWindow, formNeeds, type CircularInput, type SeatInput } from "./admission-schema";

/** A class row as stored: its own dates become Dhaka-day moments. */
const seatData = (s: SeatInput) => ({
  classId: s.classId, seats: s.seats, fee: s.fee, selection: s.selection, isOpen: s.isOpen,
  applyFrom: s.applyFrom ? circularWindow(s.applyFrom, s.applyFrom).applyFrom : null,
  applyTo: s.applyTo ? circularWindow(s.applyTo, s.applyTo).applyTo : null,
  minAge: s.minAge, maxAge: s.maxAge,
});
type SeatLike = { classId: number; seats: number; fee: string | { toString(): string }; selection: string; isOpen: boolean; applyFrom: string | Date | null; applyTo: string | Date | null; minAge: number | null; maxAge: number | null };
const ymd = (d: string | Date | null) => (d === null ? "" : typeof d === "string" ? d : toDhakaYmd(d));
const seatText = (s: SeatLike) => `${s.classId}:${s.seats}:${s.fee.toString()}:${s.selection}${s.isOpen ? "" : ":CLOSED"}${s.applyFrom || s.applyTo ? `:${ymd(s.applyFrom)}..${ymd(s.applyTo)}` : ""}${s.minAge !== null || s.maxAge !== null ? `:age ${s.minAge ?? ""}-${s.maxAge ?? ""}` : ""}`;

const seatSelect = { id: true, classId: true, seats: true, fee: true, selection: true, isOpen: true, applyFrom: true, applyTo: true, minAge: true, maxAge: true, selectedAt: true, resultAt: true, docs: true, class: { select: { nameBn: true, nameEn: true, order: true, level: true, hasGroups: true } } } as const;

export async function listCirculars(sdb: SchoolDb) {
  const rows = await sdb.admissionCircular.findMany({
    orderBy: [{ applyFrom: "desc" }, { id: "desc" }],
    select: { id: true, title: true, applyFrom: true, applyTo: true, publishedAt: true, session: { select: { name: true } }, _count: { select: { applications: true } }, seats: { select: { seats: true, isOpen: true, applyFrom: true, applyTo: true } } },
  });
  return rows.map(({ seats, _count, ...c }) => ({ ...c, classes: seats, seats: seats.reduce((t, s) => t + s.seats, 0), applications: _count.applications }));
}

export async function getCircular(sdb: SchoolDb, id: number) {
  const c = await sdb.admissionCircular.findUnique({
    where: { id },
    select: { id: true, sessionId: true, title: true, notes: true, applyFrom: true, applyTo: true, ageOn: true, publishedAt: true, quotas: true, session: { select: { name: true } }, seats: { select: seatSelect } },
  });
  if (!c) return null;
  const counts = await sdb.admissionApplication.groupBy({ by: ["seatId", "status"], where: { circularId: id }, _count: { _all: true } });
  const bySeat = new Map<number, Partial<Record<ApplicationStatus, number>>>();
  for (const r of counts) bySeat.set(r.seatId, { ...bySeat.get(r.seatId), [r.status]: r._count._all });
  const seats = c.seats
    .sort((a, b) => a.class.order - b.class.order)
    .map((s) => {
      const by = bySeat.get(s.id) ?? {};
      return { ...s, fee: s.fee.toString(), applied: Object.values(by).reduce((t, n) => t + (n ?? 0), 0), byStatus: by };
    });
  return { ...c, seats, applications: seats.reduce((t, s) => t + s.applied, 0) };
}
export type CircularDetail = NonNullable<Awaited<ReturnType<typeof getCircular>>>;

/** The form's choices: sessions (current and coming first) and the school's active classes. */
export async function circularChoices(sdb: SchoolDb) {
  const [sessions, classes] = await Promise.all([
    sdb.academicSession.findMany({ orderBy: [{ startDate: "desc" }], take: 6, select: { id: true, name: true, isCurrent: true, type: true } }),
    sdb.schoolClass.findMany({ where: { isActive: true }, orderBy: { order: "asc" }, select: { id: true, nameBn: true, nameEn: true, level: true, order: true, hasGroups: true } }),
  ]);
  return { sessions, classes };
}

type Result = { ok: true; id: number } | { ok: false; errors: Record<string, string> };

/** New (`id` null) or edit, with its seats. The session and classes are checked through `sdb`. */
export async function saveCircular(sdb: SchoolDb, schoolId: number, id: number | null, input: CircularInput, actorId: number): Promise<Result> {
  if (!(await sdb.academicSession.findUnique({ where: { id: input.sessionId }, select: { id: true } }))) return { ok: false, errors: { sessionId: "required" } };
  const classIds = input.seats.map((s) => s.classId);
  const found = await sdb.schoolClass.findMany({ where: { id: { in: classIds }, isActive: true }, select: { id: true, level: true, order: true, hasGroups: true } });
  if (found.length !== new Set(classIds).size) return { ok: false, errors: { seats: "noSeats" } };
  // choosing by SSC GPA only makes sense where the form asks the SSC result (class 11-12)
  const kind = new Map(found.map((c) => [c.id, c]));
  const merit = Object.fromEntries(input.seats.filter((s) => s.selection === "MERIT" && !formNeeds(kind.get(s.classId)!).ssc).map((s) => [`selection_${s.classId}`, "meritSsc"]));
  if (Object.keys(merit).length) return { ok: false, errors: merit };
  const data = { sessionId: input.sessionId, title: input.title, notes: input.notes, ageOn: input.ageOn ? dateOnly(input.ageOn) : null, ...circularWindow(input.applyFrom, input.applyTo) };

  if (id === null) {
    const c = await sdb.$transaction(async (tx) => {
      const c = await tx.admissionCircular.create({ data: { schoolId, ...data } });
      await tx.admissionSeat.createMany({ data: input.seats.map((s) => ({ schoolId, circularId: c.id, ...seatData(s) })) });
      await audit(tx, { schoolId, userId: actorId, action: "CREATE", entity: "AdmissionCircular", entityId: c.id, after: { title: data.title, from: input.applyFrom, to: input.applyTo, ageOn: input.ageOn, seats: input.seats.map(seatText).join(", ") } });
      return c;
    });
    return { ok: true, id: c.id };
  }

  const before = await sdb.admissionCircular.findUnique({ where: { id }, select: { title: true, notes: true, sessionId: true, applyFrom: true, applyTo: true, ageOn: true, seats: { select: { id: true, classId: true, seats: true, fee: true, selection: true, isOpen: true, applyFrom: true, applyTo: true, minAge: true, maxAge: true, selectedAt: true, _count: { select: { applications: true } } } } } });
  if (!before) return { ok: false, errors: { form: "notFound" } };
  const wanted = new Map(input.seats.map((s) => [s.classId, s]));
  const errors: Record<string, string> = {};
  for (const s of before.seats) {
    if (s._count.applications === 0) continue;
    const w = wanted.get(s.classId);
    if (!w) errors[`seats_${s.classId}`] = "inUse";
    else if (w.fee !== s.fee.toFixed(2)) errors[`fee_${s.classId}`] = "feeLocked";
    // once the children are chosen (T6.11), the seats and the way stay as they were chosen with
    else if (s.selectedAt && (w.seats !== s.seats || w.selection !== s.selection)) errors[`seats_${s.classId}`] = "chosenLocked";
  }
  const anyApplied = before.seats.some((s) => s._count.applications > 0);
  if (anyApplied && input.sessionId !== before.sessionId) errors.sessionId = "locked";
  if (Object.keys(errors).length) return { ok: false, errors };

  await sdb.$transaction(async (tx) => {
    await tx.admissionCircular.update({ where: { id }, data });
    const have = new Map(before.seats.map((s) => [s.classId, s]));
    const gone = before.seats.filter((s) => !wanted.has(s.classId)).map((s) => s.id);
    if (gone.length) await tx.admissionSeat.deleteMany({ where: { id: { in: gone } } });
    for (const s of input.seats) {
      const old = have.get(s.classId);
      if (old) await tx.admissionSeat.update({ where: { id: old.id }, data: seatData(s) }); // same class, so classId stays
      else await tx.admissionSeat.create({ data: { schoolId, circularId: id, ...seatData(s) } });
    }
    await audit(tx, {
      schoolId, userId: actorId, action: "UPDATE", entity: "AdmissionCircular", entityId: id,
      before: { title: before.title, notes: before.notes, from: toDhakaYmd(before.applyFrom), to: toDhakaYmd(before.applyTo), ageOn: before.ageOn ? before.ageOn.toISOString().slice(0, 10) : null, seats: before.seats.map(seatText).join(", ") },
      after: { title: data.title, notes: data.notes, from: input.applyFrom, to: input.applyTo, ageOn: input.ageOn, seats: input.seats.map(seatText).join(", ") },
    });
  });
  return { ok: true, id };
}

/** Publish (on the website from now) or take back to a draft (off the website; applications stay). */
export async function setCircularPublished(sdb: SchoolDb, schoolId: number, id: number, publish: boolean, actorId: number, now = new Date()) {
  const c = await sdb.admissionCircular.findUnique({ where: { id }, select: { publishedAt: true, applyTo: true, _count: { select: { seats: true } } } });
  if (!c) return { ok: false as const, error: "notFound" };
  if (publish && c._count.seats === 0) return { ok: false as const, error: "noSeats" };
  if (publish && c.applyTo < now) return { ok: false as const, error: "ended" };
  if (Boolean(c.publishedAt) === publish) return { ok: true as const };
  await sdb.$transaction(async (tx) => {
    await tx.admissionCircular.update({ where: { id }, data: { publishedAt: publish ? now : null } });
    await audit(tx, { schoolId, userId: actorId, action: publish ? "PUBLISH" : "UNPUBLISH", entity: "AdmissionCircular", entityId: id, after: { published: publish } });
  });
  return { ok: true as const };
}

/** Stop one class early (seats full …) or open it again, without touching the rest. */
export async function setSeatOpen(sdb: SchoolDb, schoolId: number, seatId: number, open: boolean, actorId: number) {
  const s = await sdb.admissionSeat.findUnique({ where: { id: seatId }, select: { circularId: true, isOpen: true, class: { select: { nameEn: true } } } });
  if (!s) return null;
  if (s.isOpen !== open) {
    await sdb.$transaction(async (tx) => {
      await tx.admissionSeat.update({ where: { id: seatId }, data: { isOpen: open } });
      await audit(tx, { schoolId, userId: actorId, action: "UPDATE", entity: "AdmissionCircular", entityId: s.circularId, before: { [s.class.nameEn]: s.isOpen ? "open" : "closed" }, after: { [s.class.nameEn]: open ? "open" : "closed" } });
    });
  }
  return s.circularId;
}

/** Only a draft nobody applied to. */
export async function deleteCircular(sdb: SchoolDb, schoolId: number, id: number, actorId: number) {
  const c = await sdb.admissionCircular.findUnique({ where: { id }, select: { title: true, publishedAt: true, _count: { select: { applications: true } } } });
  if (!c) return { ok: false as const, error: "notFound" };
  if (c.publishedAt || c._count.applications > 0) return { ok: false as const, error: "inUse" };
  await sdb.$transaction(async (tx) => {
    await tx.admissionSeat.deleteMany({ where: { circularId: id } });
    await tx.admissionCircular.delete({ where: { id } });
    await audit(tx, { schoolId, userId: actorId, action: "DELETE", entity: "AdmissionCircular", entityId: id, before: { title: c.title } });
  });
  return { ok: true as const };
}

// ── Public (the school's website) ──────────────────────────────────────

const publicSelect = { id: true, title: true, notes: true, applyFrom: true, applyTo: true, ageOn: true, publishedAt: true, session: { select: { name: true } }, seats: { select: seatSelect } } as const satisfies Prisma.AdmissionCircularSelect;
type RawPublic = Prisma.AdmissionCircularGetPayload<{ select: typeof publicSelect }>;
const sortSeats = ({ seats, ...c }: RawPublic) => ({ ...c, seats: [...seats].sort((a, b) => a.class.order - b.class.order).map((s) => ({ ...s, fee: s.fee.toString() })) });

/** Published circulars a parent may see: open or coming, and those closed in the last 60 days (to look up an application). */
export async function publicCirculars(sdb: SchoolDb, now: Date) {
  const since = new Date(now.getTime() - 60 * 24 * 3600_000);
  const rows = await sdb.admissionCircular.findMany({ where: { publishedAt: { not: null, lte: now }, applyTo: { gte: since } }, orderBy: [{ applyFrom: "desc" }, { id: "desc" }], take: 10, select: publicSelect });
  return rows.map(sortSeats);
}

export async function publicCircular(sdb: SchoolDb, id: number, now: Date) {
  const c = await sdb.admissionCircular.findFirst({ where: { id, publishedAt: { not: null, lte: now } }, select: publicSelect });
  return c ? sortSeats(c) : null;
}
export type PublicCircular = NonNullable<Awaited<ReturnType<typeof publicCircular>>>;
