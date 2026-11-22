// Student leave (T8.6). Always called with `sdb`. Rules: student-leave-schema.ts (tested).
//
//   apply     a guardian for the chosen child (portal), or staff (studentLeave.decide) for a
//             student of a section they may answer for — optionally approved at once
//   decide    the class teacher of the student's section (this session) or the admin
//   cancel    the guardian, while it waits or before an approved leave starts
//   revoke    the class teacher / admin takes an approved leave back: the LEAVE marks it put
//             in the attendance sheet are removed (mark those days again)
//   overlay   approved leave shows in attendance (sheet starts them as LEAVE, the month report,
//             Excel and the portal calendar show LEAVE on unmarked school days up to today);
//             no rows are written ahead
// Approving turns the days already marked (up to today) into LEAVE — the caller then takes back
// any "absent" SMS still waiting for those days. Every change goes to the audit log.
import "server-only";
import type { LeaveStatus, Prisma, Role } from "@prisma/client";
import { addDays, dateOnly, ymdOf } from "@/lib/dates";
import { audit } from "@/server/audit";
import type { SchoolDb } from "@/server/db/school-db";
import { offDays } from "@/server/school/off-days";
import { canCancel, insideSession, leaveDays, type StudentLeaveInput } from "./student-leave-schema";
import { notify } from "@/server/notifications/notify";

export * from "./student-leave-schema";

type Tx = Parameters<Parameters<SchoolDb["$transaction"]>[0]>[0];
type Result = { ok: true } | { ok: false; error: string };
export type Decider = { id: number; roles: readonly Role[] };

const yearRange = (year: number) => ({ gte: dateOnly(`${year}-01-01`), lte: dateOnly(`${year}-12-31`) });

/** The sections this user may answer for: null = all (admin); a class teacher their own, this session. */
export async function deciderSections(sdb: SchoolDb, user: Decider): Promise<Set<number> | null> {
  if (user.roles.includes("ADMIN")) return null;
  if (!user.roles.includes("CLASS_TEACHER")) return new Set();
  const staff = await sdb.staff.findFirst({ where: { userId: user.id, isActive: true }, select: { id: true } });
  if (!staff) return new Set();
  const rows = await sdb.classTeacherAssignment.findMany({ where: { staffId: staff.id, session: { isCurrent: true } }, select: { sectionId: true } });
  return new Set(rows.map((r) => r.sectionId));
}
const mayAnswer = (sections: Set<number> | null, sectionId: number) => sections === null || sections.has(sectionId);

const enrollmentSelect = {
  id: true, status: true, sectionId: true, roll: true,
  student: { select: { id: true, nameEn: true, nameBn: true, studentCode: true, status: true } },
  session: { select: { startDate: true, endDate: true, isCurrent: true } },
  section: { select: { name: true, class: { select: { nameEn: true } } } },
} satisfies Prisma.EnrollmentSelect;
type EnrollmentRow = Prisma.EnrollmentGetPayload<{ select: typeof enrollmentSelect }>;
const label = (e: EnrollmentRow) => `${e.section.class.nameEn} ${e.section.name} · Roll ${e.roll} · ${e.student.nameEn} (${e.student.studentCode})`;

/** The current enrollment of a student by their ID (studentCode), for the office's form. */
export function enrollmentByCode(sdb: SchoolDb, studentCode: string) {
  return sdb.enrollment.findFirst({
    where: { student: { studentCode: studentCode.trim() }, status: "ACTIVE", session: { isCurrent: true } },
    orderBy: { id: "desc" },
    select: { id: true },
  });
}

export function countSchoolDays(sdb: SchoolDb, from: string, to: string) {
  return offDays(sdb, from, to).then((off) => leaveDays(from, to, off).length);
}

function clash(db: SchoolDb | Tx, enrollmentId: number, from: string, to: string, statuses: LeaveStatus[], notId?: number) {
  return db.studentLeave.findFirst({
    where: { enrollmentId, status: { in: statuses }, from: { lte: dateOnly(to) }, to: { gte: dateOnly(from) }, ...(notId ? { id: { not: notId } } : {}) },
    select: { id: true },
  });
}

export type ApplyResult = { ok: true; id: number; days: number; approved: boolean; marked: string[] } | { ok: false; error: string; field?: string };

/**
 * A new request for `enrollmentId` (a current, active one). `sections` = who is applying may
 * write for these sections (null = any; the portal passes null after checking the child).
 */
export async function applyStudentLeave(
  sdb: SchoolDb,
  schoolId: number,
  actorId: number,
  enrollmentId: number,
  input: StudentLeaveInput,
  opts: { sections: Set<number> | null; approveNow?: boolean; note?: string | null; today: string },
): Promise<ApplyResult> {
  const e = await sdb.enrollment.findUnique({ where: { id: enrollmentId }, select: enrollmentSelect });
  if (!e || e.status !== "ACTIVE" || e.student.status !== "ACTIVE" || !e.session.isCurrent || !mayAnswer(opts.sections, e.sectionId)) return { ok: false, error: "student", field: "student" };
  if (!insideSession(input, { from: ymdOf(e.session.startDate), to: ymdOf(e.session.endDate) })) return { ok: false, error: "session", field: "from" };
  const days = await countSchoolDays(sdb, input.from, input.to);
  if (days === 0) return { ok: false, error: "noSchoolDays", field: "to" };
  if (await clash(sdb, e.id, input.from, input.to, ["PENDING", "APPROVED"])) return { ok: false, error: "overlap", field: "from" };
  const approve = !!opts.approveNow;
  let marked: string[] = [];
  const id = await sdb.$transaction(async (tx) => {
    const r = await tx.studentLeave.create({
      data: {
        schoolId, enrollmentId: e.id, from: dateOnly(input.from), to: dateOnly(input.to), days, reason: input.reason, requestedById: actorId,
        ...(approve ? { status: "APPROVED" as const, decidedById: actorId, decidedAt: new Date(), note: opts.note ?? null } : {}),
      },
      select: { id: true },
    });
    await audit(tx, {
      schoolId, userId: actorId, action: "LEAVE_APPLY", entity: "StudentLeave", entityId: `${r.id} ${label(e)}`,
      after: { from: input.from, to: input.to, days, reason: input.reason, status: approve ? "APPROVED" : "PENDING" },
    });
    if (approve) marked = await markLeave(tx, schoolId, actorId, r.id, e, input.from, input.to, opts.today);
    // T14.3: a request that waits → the section's class teacher this session (none: the admins)
    else {
      const teachers = await tx.classTeacherAssignment.findMany({ where: { sectionId: e.sectionId, session: { isCurrent: true } }, select: { staff: { select: { userId: true } } } });
      const ids = teachers.map((t) => t.staff.userId).filter((id): id is number => id !== null);
      await notify(tx, { schoolId, to: ids.length ? { userIds: ids, except: actorId } : { roles: ["ADMIN"], except: actorId }, kind: "studentLeave.requested", params: { name: e.student.nameBn }, link: "/admin/student-leave", refKey: `sleave:${r.id}` });
    }
    return r.id;
  });
  return { ok: true, id, days, approved: approve, marked };
}

const requestSelect = {
  id: true, enrollmentId: true, from: true, to: true, days: true, status: true, note: true,
  enrollment: { select: enrollmentSelect },
} satisfies Prisma.StudentLeaveSelect;

/** The class teacher's or admin's answer. `marked` = days turned into LEAVE (for the absent SMS). */
export async function decideStudentLeave(
  sdb: SchoolDb,
  schoolId: number,
  user: Decider,
  requestId: number,
  d: { approve: boolean; note: string | null },
  today: string,
): Promise<{ ok: true; enrollmentId: number; marked: string[] } | { ok: false; error: string }> {
  const r = await sdb.studentLeave.findUnique({ where: { id: requestId }, select: requestSelect });
  if (!r || !mayAnswer(await deciderSections(sdb, user), r.enrollment.sectionId)) return { ok: false, error: "notFound" };
  if (r.status !== "PENDING") return { ok: false, error: "notPending" };
  const from = ymdOf(r.from);
  const to = ymdOf(r.to);
  let days = r.days;
  if (d.approve) {
    days = await countSchoolDays(sdb, from, to);
    if (days === 0) return { ok: false, error: "noSchoolDays" };
    if (await clash(sdb, r.enrollmentId, from, to, ["APPROVED"], r.id)) return { ok: false, error: "overlap" };
  }
  const status = d.approve ? ("APPROVED" as const) : ("DECLINED" as const);
  let marked: string[] = [];
  const moved = await sdb.$transaction(async (tx) => {
    const u = await tx.studentLeave.updateMany({ where: { id: r.id, status: "PENDING" }, data: { status, days, note: d.note, decidedById: user.id, decidedAt: new Date() } });
    if (u.count === 0) return false;
    await audit(tx, {
      schoolId, userId: user.id, action: d.approve ? "LEAVE_APPROVE" : "LEAVE_DECLINE", entity: "StudentLeave", entityId: `${r.id} ${label(r.enrollment)}`,
      before: { status: "PENDING", days: r.days }, after: { status, days, from, to, ...(d.note ? { note: d.note } : {}) },
    });
    if (d.approve) marked = await markLeave(tx, schoolId, user.id, r.id, r.enrollment, from, to, today);
    return true;
  });
  return moved ? { ok: true, enrollmentId: r.enrollmentId, marked } : { ok: false, error: "notPending" };
}

/** The guardian takes a request of their child back (`studentId` = the portal's chosen child). */
export async function cancelStudentLeave(sdb: SchoolDb, schoolId: number, requestId: number, studentId: number, actorId: number, today: string): Promise<Result> {
  const r = await sdb.studentLeave.findUnique({ where: { id: requestId }, select: requestSelect });
  if (!r || r.enrollment.student.id !== studentId) return { ok: false, error: "notFound" };
  if (!canCancel({ status: r.status, from: ymdOf(r.from) }, today)) return { ok: false, error: "cannotCancel" };
  await sdb.$transaction(async (tx) => {
    await tx.studentLeave.update({ where: { id: r.id }, data: { status: "CANCELLED" } });
    await audit(tx, { schoolId, userId: actorId, action: "LEAVE_CANCEL", entity: "StudentLeave", entityId: `${r.id} ${label(r.enrollment)}`, before: { status: r.status }, after: { status: "CANCELLED" } });
  });
  return { ok: true };
}

/** Take an approved leave back; the LEAVE marks it put in the attendance sheet go. */
export async function revokeStudentLeave(sdb: SchoolDb, schoolId: number, user: Decider, requestId: number, note: string | null): Promise<Result> {
  const r = await sdb.studentLeave.findUnique({ where: { id: requestId }, select: requestSelect });
  if (!r || !mayAnswer(await deciderSections(sdb, user), r.enrollment.sectionId)) return { ok: false, error: "notFound" };
  if (r.status !== "APPROVED") return { ok: false, error: "notApproved" };
  await sdb.$transaction(async (tx) => {
    await tx.studentLeave.update({ where: { id: r.id }, data: { status: "CANCELLED", note: note ?? r.note, decidedById: user.id, decidedAt: new Date() } });
    const where = { enrollmentId: r.enrollmentId, status: "LEAVE" as const, date: { gte: r.from, lte: r.to } };
    const marks = await tx.attendance.findMany({ where, select: { date: true } });
    if (marks.length) await tx.attendance.deleteMany({ where });
    await audit(tx, {
      schoolId, userId: user.id, action: "LEAVE_REVOKE", entity: "StudentLeave", entityId: `${r.id} ${label(r.enrollment)}`,
      before: { status: "APPROVED" }, after: { status: "CANCELLED", ...(note ? { note } : {}), ...(marks.length ? { attendanceRemoved: marks.map((m) => ymdOf(m.date)).join(", ") } : {}) },
    });
  });
  return { ok: true };
}

/** Days already marked (from .. today) become LEAVE. Returns those dates. */
async function markLeave(tx: Tx, schoolId: number, actorId: number, requestId: number, e: EnrollmentRow, from: string, to: string, today: string): Promise<string[]> {
  const end = to < today ? to : today;
  if (from > end) return [];
  const rows = await tx.attendance.findMany({ where: { enrollmentId: e.id, date: { gte: dateOnly(from), lte: dateOnly(end) }, status: { not: "LEAVE" } }, select: { date: true, status: true } });
  if (rows.length === 0) return [];
  await tx.attendance.updateMany({ where: { enrollmentId: e.id, date: { in: rows.map((x) => x.date) } }, data: { status: "LEAVE", takenById: actorId } });
  const who = `Roll ${e.roll} · ${e.student.nameEn} (${e.student.studentCode})`;
  await audit(tx, {
    schoolId, userId: actorId, action: "UPDATE", entity: "Attendance", entityId: `leave ${requestId} · ${e.section.class.nameEn} ${e.section.name}`,
    before: Object.fromEntries(rows.map((x) => [`${who} ${ymdOf(x.date)}`, x.status])),
    after: Object.fromEntries(rows.map((x) => [`${who} ${ymdOf(x.date)}`, "LEAVE"])),
  });
  return rows.map((x) => ymdOf(x.date));
}

// ── Reading ───────────────────────────────────────────────────────────────

const person = { select: { phone: true, email: true, staff: { select: { nameBn: true, nameEn: true } }, guardian: { select: { name: true } } } } as const;
const listSelect = {
  id: true, enrollmentId: true, from: true, to: true, days: true, status: true, reason: true, note: true, createdAt: true, requestedById: true,
  enrollment: {
    select: {
      roll: true, sectionId: true,
      student: { select: { id: true, nameBn: true, nameEn: true, studentCode: true } },
      section: { select: { name: true, class: { select: { nameBn: true, nameEn: true } } } },
    },
  },
  requestedBy: person,
  decidedBy: person,
} satisfies Prisma.StudentLeaveSelect;
const rowOf = (r: Prisma.StudentLeaveGetPayload<{ select: typeof listSelect }>) => ({ ...r, from: ymdOf(r.from), to: ymdOf(r.to) });
export type StudentLeaveRow = ReturnType<typeof rowOf>;

/** One student's requests (the portal), newest first. */
export async function childLeaves(sdb: SchoolDb, studentId: number) {
  const rows = await sdb.studentLeave.findMany({ where: { enrollment: { studentId } }, orderBy: [{ from: "desc" }, { id: "desc" }], take: 100, select: listSelect });
  return rows.map(rowOf);
}

export type StudentLeaveFilter = { status: LeaveStatus | "ALL"; sectionId: number | null; year: number };

/** The staff list, limited to `sections` (null = all). Waiting ones first, oldest first. */
export async function studentLeaveList(sdb: SchoolDb, sections: Set<number> | null, f: StudentLeaveFilter) {
  if (sections && sections.size === 0) return [];
  const only = f.sectionId ? (mayAnswer(sections, f.sectionId) ? [f.sectionId] : []) : sections ? [...sections] : null;
  if (only && only.length === 0) return [];
  const rows = await sdb.studentLeave.findMany({
    where: {
      ...(f.status === "ALL" ? {} : { status: f.status }),
      ...(only ? { enrollment: { sectionId: { in: only } } } : {}),
      ...(f.status === "PENDING" ? {} : { from: yearRange(f.year) }),
    },
    orderBy: [{ from: "desc" }, { id: "desc" }],
    take: 500,
    select: listSelect,
  });
  const list = rows.map(rowOf);
  return [...list.filter((r) => r.status === "PENDING").reverse(), ...list.filter((r) => r.status !== "PENDING")];
}

/** How many wait for this user's answer (the dashboard). */
export async function pendingStudentLeave(sdb: SchoolDb, sections: Set<number> | null) {
  if (sections && sections.size === 0) return 0;
  return sdb.studentLeave.count({ where: { status: "PENDING", ...(sections ? { enrollment: { sectionId: { in: [...sections] } } } : {}) } });
}

/** Sections the user may pick in the filter (their own, or all for the admin). */
export async function deciderSectionList(sdb: SchoolDb, sections: Set<number> | null) {
  return sdb.section.findMany({
    where: { isActive: true, class: { isActive: true }, ...(sections ? { id: { in: [...sections] } } : {}) },
    orderBy: [{ class: { order: "asc" } }, { shift: "asc" }, { version: "asc" }, { name: "asc" }],
    select: { id: true, name: true, class: { select: { nameBn: true, nameEn: true } } },
  });
}

/** Approved leave of these enrollments touching the range: enrollmentId → dates covered (inside it). */
export async function approvedStudentLeaveDays(sdb: SchoolDb, enrollmentIds: readonly number[], from: string, to: string): Promise<Map<number, Set<string>>> {
  const out = new Map<number, Set<string>>();
  if (enrollmentIds.length === 0) return out;
  const rows = await sdb.studentLeave.findMany({
    where: { status: "APPROVED", enrollmentId: { in: [...enrollmentIds] }, from: { lte: dateOnly(to) }, to: { gte: dateOnly(from) } },
    select: { enrollmentId: true, from: true, to: true },
  });
  for (const r of rows) {
    const set = out.get(r.enrollmentId) ?? new Set<string>();
    const a = ymdOf(r.from) > from ? ymdOf(r.from) : from;
    const b = ymdOf(r.to) < to ? ymdOf(r.to) : to;
    for (let d = a; d <= b; d = addDays(d, 1)) set.add(d);
    out.set(r.enrollmentId, set);
  }
  return out;
}
