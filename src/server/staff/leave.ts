// Staff leave (T8). Always called with `sdb`. The rules are in leave-schema.ts (tested there).
//
//   apply     a staff member for themselves (leave.apply), or the admin for anyone (leave.approve),
//             who may approve it at once. days = school days in the range (off days left out)
//   decide    the admin approves or declines a waiting request, with an optional note. Approving
//             counts the days again (a holiday may have been added) and marks the days already
//             in the attendance sheet as LEAVE
//   cancel    the applicant, while it waits or before an approved leave starts
//   revoke    the admin takes an approved leave back: the LEAVE marks it made in the attendance
//             sheet are removed, so those days are marked again by hand
//   overlay   approved leave shows in staff attendance (day sheet starts them as LEAVE, the month
//             grid shows LEAVE on days nobody marked) without writing rows ahead of time
// Every change goes to the audit log.
import "server-only";
import type { LeaveStatus, Prisma } from "@prisma/client";
import { addDays, dateOnly, ymdOf } from "@/lib/dates";
import { audit } from "@/server/audit";
import type { SchoolDb } from "@/server/db/school-db";
import { offDays } from "@/server/school/off-days";
import { canCancel, leaveBalances, leaveDays, leaveYear, overQuota, type LeaveInput, type LeaveTypeInput } from "./leave-schema";

export * from "./leave-schema";

type Tx = Parameters<Parameters<SchoolDb["$transaction"]>[0]>[0];
type Result = { ok: true; id?: number } | { ok: false; error: string; field?: string };

const yearRange = (year: number) => ({ gte: dateOnly(`${year}-01-01`), lte: dateOnly(`${year}-12-31`) });
const typeLabel = (t: { nameEn: string }) => t.nameEn;

// ── Leave types ───────────────────────────────────────────────────────────

export async function listLeaveTypes(sdb: SchoolDb, activeOnly = false) {
  const rows = await sdb.leaveType.findMany({
    where: activeOnly ? { isActive: true } : {},
    orderBy: [{ isActive: "desc" }, { sortOrder: "asc" }, { id: "asc" }],
    select: { id: true, nameBn: true, nameEn: true, daysPerYear: true, isActive: true, sortOrder: true, _count: { select: { requests: true } } },
  });
  return rows.map(({ _count, ...t }) => ({ ...t, used: _count.requests > 0 }));
}
export type LeaveTypeRow = Awaited<ReturnType<typeof listLeaveTypes>>[number];

export async function saveLeaveType(sdb: SchoolDb, schoolId: number, id: number | null, input: LeaveTypeInput, actorId: number): Promise<Result> {
  const before = id ? await sdb.leaveType.findUnique({ where: { id }, select: { nameBn: true, nameEn: true, daysPerYear: true, sortOrder: true } }) : null;
  if (id && !before) return { ok: false, error: "notFound", field: "form" };
  const taken = await sdb.leaveType.count({ where: { ...(id ? { id: { not: id } } : {}), OR: [{ nameBn: input.nameBn }, { nameEn: input.nameEn }] } });
  if (taken) return { ok: false, error: "nameTaken", field: "nameEn" };
  let newId = id ?? 0;
  await sdb.$transaction(async (tx) => {
    if (id) await tx.leaveType.update({ where: { id }, data: input });
    else newId = (await tx.leaveType.create({ data: { schoolId, ...input } })).id;
    await audit(tx, { schoolId, userId: actorId, action: id ? "UPDATE" : "CREATE", entity: "LeaveType", entityId: newId, ...(before ? { before } : {}), after: { ...input } });
  });
  return { ok: true, id: newId };
}

export async function setLeaveTypeActive(sdb: SchoolDb, schoolId: number, id: number, active: boolean, actorId: number): Promise<Result> {
  const t = await sdb.leaveType.findUnique({ where: { id }, select: { isActive: true, nameEn: true } });
  if (!t) return { ok: false, error: "notFound" };
  if (t.isActive === active) return { ok: true };
  await sdb.$transaction(async (tx) => {
    await tx.leaveType.update({ where: { id }, data: { isActive: active } });
    await audit(tx, { schoolId, userId: actorId, action: active ? "ACTIVATE" : "DEACTIVATE", entity: "LeaveType", entityId: `${id} ${t.nameEn}`, before: { isActive: !active }, after: { isActive: active } });
  });
  return { ok: true };
}

/** Only a type nobody applied for can be deleted (a typo); otherwise switch it off. */
export async function deleteLeaveType(sdb: SchoolDb, schoolId: number, id: number, actorId: number): Promise<Result> {
  const t = (await listLeaveTypes(sdb)).find((x) => x.id === id);
  if (!t) return { ok: false, error: "notFound" };
  if (t.used) return { ok: false, error: "leaveTypeUsed" };
  await sdb.$transaction(async (tx) => {
    await tx.leaveType.delete({ where: { id } });
    await audit(tx, { schoolId, userId: actorId, action: "DELETE", entity: "LeaveType", entityId: id, before: { nameBn: t.nameBn, nameEn: t.nameEn, daysPerYear: t.daysPerYear } });
  });
  return { ok: true };
}

// ── Who ───────────────────────────────────────────────────────────────────

const staffSelect = { id: true, nameBn: true, nameEn: true, designation: true, isActive: true, userId: true } as const;

/** The staff record of a login (null: an admin login with no staff record can't apply for itself). */
export function staffOfUser(sdb: SchoolDb, userId: number) {
  return sdb.staff.findFirst({ where: { userId }, select: staffSelect });
}

/** Active staff for the admin's "apply for" list. */
export function activeStaff(sdb: SchoolDb) {
  return sdb.staff.findMany({ where: { isActive: true }, orderBy: [{ nameEn: "asc" }], select: staffSelect });
}

// ── Applying and deciding ─────────────────────────────────────────────────

/** School days of a range in this school (weekly days off and holidays left out). */
export async function countLeaveDays(sdb: SchoolDb, from: string, to: string): Promise<number> {
  return leaveDays(from, to, await offDays(sdb, from, to)).length;
}

/** A waiting or approved request of this person that shares a day with the range. */
function clash(db: SchoolDb | Tx, staffId: number, from: string, to: string, statuses: LeaveStatus[], notId?: number) {
  return db.leaveRequest.findFirst({
    where: { staffId, status: { in: statuses }, from: { lte: dateOnly(to) }, to: { gte: dateOnly(from) }, ...(notId ? { id: { not: notId } } : {}) },
    select: { id: true, from: true, to: true, status: true },
  });
}

/** Days of this type already approved for this person in the year. */
async function takenDays(db: SchoolDb | Tx, staffId: number, typeId: number, year: number, notId?: number) {
  const rows = await db.leaveRequest.findMany({ where: { staffId, typeId, status: "APPROVED", from: yearRange(year), ...(notId ? { id: { not: notId } } : {}) }, select: { days: true } });
  return rows.reduce((a, r) => a + r.days, 0);
}

export type ApplyResult = { ok: true; id: number; days: number; over: number; approved: boolean } | { ok: false; error: string; field?: string };

/**
 * A new request. `self`: the staff member applies for themselves (else the admin for `staffId`).
 * `approveNow`: the admin approves it in the same step. `over` = days past the yearly quota.
 */
export async function applyLeave(
  sdb: SchoolDb,
  schoolId: number,
  actorId: number,
  staffId: number,
  input: LeaveInput,
  opts: { approveNow?: boolean; note?: string | null; today: string },
): Promise<ApplyResult> {
  const [staff, type] = await Promise.all([
    sdb.staff.findUnique({ where: { id: staffId }, select: staffSelect }),
    sdb.leaveType.findUnique({ where: { id: input.typeId }, select: { id: true, nameEn: true, isActive: true, daysPerYear: true } }),
  ]);
  if (!staff || !staff.isActive) return { ok: false, error: "staff", field: "staffId" };
  if (!type || !type.isActive) return { ok: false, error: "type", field: "typeId" };
  const days = await countLeaveDays(sdb, input.from, input.to);
  if (days === 0) return { ok: false, error: "noSchoolDays", field: "to" };
  if (await clash(sdb, staffId, input.from, input.to, ["PENDING", "APPROVED"])) return { ok: false, error: "overlap", field: "from" };
  const over = overQuota(type.daysPerYear, await takenDays(sdb, staffId, type.id, leaveYear(input.from)), days);

  const approve = !!opts.approveNow;
  const id = await sdb.$transaction(async (tx) => {
    const r = await tx.leaveRequest.create({
      data: {
        schoolId, staffId, typeId: type.id, from: dateOnly(input.from), to: dateOnly(input.to), days, reason: input.reason, requestedById: actorId,
        ...(approve ? { status: "APPROVED" as const, decidedById: actorId, decidedAt: new Date(), note: opts.note ?? null } : {}),
      },
      select: { id: true },
    });
    await audit(tx, {
      schoolId, userId: actorId, action: "LEAVE_APPLY", entity: "LeaveRequest", entityId: `${r.id} ${staff.nameEn}`,
      after: { staff: staff.nameEn, type: typeLabel(type), from: input.from, to: input.to, days, reason: input.reason, status: approve ? "APPROVED" : "PENDING" },
    });
    if (approve) await markLeave(tx, schoolId, actorId, { id: r.id, staffId, staffName: staff.nameEn, from: input.from, to: input.to }, opts.today);
    return r.id;
  });
  return { ok: true, id, days, over, approved: approve };
}

const requestSelect = {
  id: true, staffId: true, typeId: true, from: true, to: true, days: true, status: true, reason: true, note: true, requestedById: true,
  staff: { select: { nameEn: true, userId: true } },
  type: { select: { nameEn: true, daysPerYear: true } },
} satisfies Prisma.LeaveRequestSelect;

/**
 * The admin's answer to a waiting request. Approving counts the days again and refuses when an
 * approved leave of the same person now overlaps. `over` (approve) = days past the quota.
 */
export async function decideLeave(
  sdb: SchoolDb,
  schoolId: number,
  requestId: number,
  d: { approve: boolean; note: string | null },
  actorId: number,
  today: string,
): Promise<{ ok: true; over: number } | { ok: false; error: string }> {
  const r = await sdb.leaveRequest.findUnique({ where: { id: requestId }, select: requestSelect });
  if (!r) return { ok: false, error: "notFound" };
  if (r.status !== "PENDING") return { ok: false, error: "notPending" };
  const from = ymdOf(r.from);
  const to = ymdOf(r.to);
  let days = r.days;
  let over = 0;
  if (d.approve) {
    days = await countLeaveDays(sdb, from, to);
    if (days === 0) return { ok: false, error: "noSchoolDays" };
    if (await clash(sdb, r.staffId, from, to, ["APPROVED"], r.id)) return { ok: false, error: "overlap" };
    over = overQuota(r.type.daysPerYear, await takenDays(sdb, r.staffId, r.typeId, leaveYear(from), r.id), days);
  }
  const status = d.approve ? ("APPROVED" as const) : ("DECLINED" as const);
  const moved = await sdb.$transaction(async (tx) => {
    // only if it still waits (two admins clicking at once)
    const u = await tx.leaveRequest.updateMany({ where: { id: r.id, status: "PENDING" }, data: { status, days, note: d.note, decidedById: actorId, decidedAt: new Date() } });
    if (u.count === 0) return false;
    await audit(tx, {
      schoolId, userId: actorId, action: d.approve ? "LEAVE_APPROVE" : "LEAVE_DECLINE", entity: "LeaveRequest", entityId: `${r.id} ${r.staff.nameEn}`,
      before: { status: "PENDING", days: r.days }, after: { status, days, type: typeLabel(r.type), from, to, ...(d.note ? { note: d.note } : {}) },
    });
    if (d.approve) await markLeave(tx, schoolId, actorId, { id: r.id, staffId: r.staffId, staffName: r.staff.nameEn, from, to }, today);
    return true;
  });
  return moved ? { ok: true, over } : { ok: false, error: "notPending" };
}

/** The applicant takes their own request back (while it waits, or before an approved leave starts). */
export async function cancelLeave(sdb: SchoolDb, schoolId: number, requestId: number, actorId: number, today: string): Promise<Result> {
  const r = await sdb.leaveRequest.findUnique({ where: { id: requestId }, select: requestSelect });
  if (!r || (r.staff.userId !== actorId && r.requestedById !== actorId)) return { ok: false, error: "notFound" };
  if (!canCancel({ status: r.status, from: ymdOf(r.from) }, today)) return { ok: false, error: "cannotCancel" };
  await sdb.$transaction(async (tx) => {
    await tx.leaveRequest.update({ where: { id: r.id }, data: { status: "CANCELLED" } });
    await audit(tx, { schoolId, userId: actorId, action: "LEAVE_CANCEL", entity: "LeaveRequest", entityId: `${r.id} ${r.staff.nameEn}`, before: { status: r.status }, after: { status: "CANCELLED" } });
  });
  return { ok: true };
}

/** The admin takes an approved leave back; the LEAVE marks it put in the attendance sheet go. */
export async function revokeLeave(sdb: SchoolDb, schoolId: number, requestId: number, note: string | null, actorId: number): Promise<Result> {
  const r = await sdb.leaveRequest.findUnique({ where: { id: requestId }, select: requestSelect });
  if (!r) return { ok: false, error: "notFound" };
  if (r.status !== "APPROVED") return { ok: false, error: "notApproved" };
  const from = ymdOf(r.from);
  const to = ymdOf(r.to);
  await sdb.$transaction(async (tx) => {
    await tx.leaveRequest.update({ where: { id: r.id }, data: { status: "CANCELLED", note: note ?? r.note, decidedById: actorId, decidedAt: new Date() } });
    const marks = await tx.staffAttendance.findMany({ where: { staffId: r.staffId, status: "LEAVE", date: { gte: r.from, lte: r.to } }, select: { date: true } });
    if (marks.length) await tx.staffAttendance.deleteMany({ where: { staffId: r.staffId, status: "LEAVE", date: { gte: r.from, lte: r.to } } });
    await audit(tx, {
      schoolId, userId: actorId, action: "LEAVE_REVOKE", entity: "LeaveRequest", entityId: `${r.id} ${r.staff.nameEn}`,
      before: { status: "APPROVED" }, after: { status: "CANCELLED", from, to, ...(note ? { note } : {}), ...(marks.length ? { attendanceRemoved: marks.map((m) => ymdOf(m.date)).join(", ") } : {}) },
    });
  });
  return { ok: true };
}

/**
 * An approved leave: the days already in the attendance sheet (from .. today) become LEAVE.
 * Later days are not written — the sheet shows them from the request (overlay).
 */
async function markLeave(tx: Tx, schoolId: number, actorId: number, r: { id: number; staffId: number; staffName: string; from: string; to: string }, today: string) {
  const end = r.to < today ? r.to : today;
  if (r.from > end) return;
  const rows = await tx.staffAttendance.findMany({ where: { staffId: r.staffId, date: { gte: dateOnly(r.from), lte: dateOnly(end) }, status: { not: "LEAVE" } }, select: { date: true, status: true } });
  if (rows.length === 0) return;
  await tx.staffAttendance.updateMany({ where: { staffId: r.staffId, date: { in: rows.map((x) => x.date) } }, data: { status: "LEAVE" } });
  const label = `${r.staffName} #${r.staffId}`;
  await audit(tx, {
    schoolId, userId: actorId, action: "UPDATE", entity: "StaffAttendance", entityId: `leave ${r.id}`,
    before: Object.fromEntries(rows.map((x) => [`${label} ${ymdOf(x.date)}`, x.status])),
    after: Object.fromEntries(rows.map((x) => [`${label} ${ymdOf(x.date)}`, "LEAVE"])),
  });
}

// ── Reading ───────────────────────────────────────────────────────────────

const listSelect = {
  id: true, staffId: true, typeId: true, from: true, to: true, days: true, status: true, reason: true, note: true, createdAt: true, decidedAt: true, requestedById: true,
  staff: { select: { nameBn: true, nameEn: true, designation: true, userId: true } },
  type: { select: { nameBn: true, nameEn: true, daysPerYear: true } },
  requestedBy: { select: { phone: true, email: true, staff: { select: { nameBn: true, nameEn: true } } } },
  decidedBy: { select: { phone: true, email: true, staff: { select: { nameBn: true, nameEn: true } } } },
} satisfies Prisma.LeaveRequestSelect;

function rowOf(r: Prisma.LeaveRequestGetPayload<{ select: typeof listSelect }>) {
  return { ...r, from: ymdOf(r.from), to: ymdOf(r.to) };
}
export type LeaveRow = ReturnType<typeof rowOf>;

/** One staff member's year: their requests (and any still waiting) and the balance per type. */
export async function myLeave(sdb: SchoolDb, staffId: number, year: number) {
  const [types, rows] = await Promise.all([
    listLeaveTypes(sdb),
    sdb.leaveRequest.findMany({ where: { staffId, OR: [{ from: yearRange(year) }, { status: "PENDING" }] }, orderBy: [{ from: "desc" }, { id: "desc" }], select: listSelect }),
  ]);
  const requests = rows.map(rowOf);
  const inYear = requests.filter((r) => leaveYear(r.from) === year);
  const shown = types.filter((t) => t.isActive || inYear.some((r) => r.typeId === t.id));
  return { types: shown, requests, balances: leaveBalances(shown, inYear) };
}

export type LeaveFilter = { status: LeaveStatus | "ALL"; staffId: number | null; year: number };

/**
 * The admin's list. Waiting requests come first (oldest first), then the rest by date.
 * Each waiting one carries `over`: days past the yearly quota if it were approved.
 */
export async function leaveRequestList(sdb: SchoolDb, f: LeaveFilter) {
  const rows = await sdb.leaveRequest.findMany({
    where: {
      ...(f.status === "ALL" ? {} : { status: f.status }),
      ...(f.staffId ? { staffId: f.staffId } : {}),
      ...(f.status === "PENDING" ? {} : { from: yearRange(f.year) }),
    },
    orderBy: [{ from: "desc" }, { id: "desc" }],
    take: 500,
    select: listSelect,
  });
  const list = rows.map(rowOf);
  const pending = list.filter((r) => r.status === "PENDING");
  const taken = new Map<string, number>();
  if (pending.length) {
    const years = [...new Set(pending.map((r) => leaveYear(r.from)))];
    const approved = await sdb.leaveRequest.findMany({
      where: { status: "APPROVED", staffId: { in: [...new Set(pending.map((r) => r.staffId))] }, OR: years.map((y) => ({ from: yearRange(y) })) },
      select: { staffId: true, typeId: true, from: true, days: true },
    });
    for (const a of approved) {
      const k = `${a.staffId}:${a.typeId}:${leaveYear(ymdOf(a.from))}`;
      taken.set(k, (taken.get(k) ?? 0) + a.days);
    }
  }
  const withOver = list.map((r) => ({
    ...r,
    over: r.status === "PENDING" ? overQuota(r.type.daysPerYear, taken.get(`${r.staffId}:${r.typeId}:${leaveYear(r.from)}`) ?? 0, r.days) : 0,
  }));
  return [...withOver.filter((r) => r.status === "PENDING").reverse(), ...withOver.filter((r) => r.status !== "PENDING")];
}

/** Everyone's year: one row per active staff member (and anyone with leave that year), per type. */
export async function leaveBalanceSheet(sdb: SchoolDb, year: number) {
  const [types, rows] = await Promise.all([
    listLeaveTypes(sdb),
    sdb.leaveRequest.findMany({ where: { from: yearRange(year), status: { in: ["APPROVED", "PENDING"] } }, select: { staffId: true, typeId: true, status: true, days: true } }),
  ]);
  const staff = await sdb.staff.findMany({
    where: { OR: [{ isActive: true }, { id: { in: [...new Set(rows.map((r) => r.staffId))] } }] },
    orderBy: [{ nameEn: "asc" }],
    select: { id: true, nameBn: true, nameEn: true, designation: true, isActive: true },
  });
  const shown = types.filter((t) => t.isActive || rows.some((r) => r.typeId === t.id));
  return {
    types: shown,
    staff: staff.map((s) => {
      const b = leaveBalances(shown, rows.filter((r) => r.staffId === s.id));
      return { ...s, balances: b, taken: b.reduce((a, x) => a + x.taken, 0) };
    }),
  };
}

/** Approved leave that touches the range: staffId → the dates covered (inside the range). */
export async function approvedLeaveDays(sdb: SchoolDb, from: string, to: string): Promise<Map<number, Set<string>>> {
  const rows = await sdb.leaveRequest.findMany({
    where: { status: "APPROVED", from: { lte: dateOnly(to) }, to: { gte: dateOnly(from) } },
    select: { staffId: true, from: true, to: true },
  });
  const out = new Map<number, Set<string>>();
  for (const r of rows) {
    const set = out.get(r.staffId) ?? new Set<string>();
    const a = ymdOf(r.from) > from ? ymdOf(r.from) : from;
    const b = ymdOf(r.to) < to ? ymdOf(r.to) : to;
    for (let d = a; d <= b; d = addDays(d, 1)) set.add(d);
    out.set(r.staffId, set);
  }
  return out;
}

/** For the dashboard: how many wait, and who is on approved leave today. */
export async function leaveToday(sdb: SchoolDb, today: string) {
  const [pending, onLeave] = await Promise.all([
    sdb.leaveRequest.count({ where: { status: "PENDING" } }),
    sdb.leaveRequest.findMany({
      where: { status: "APPROVED", from: { lte: dateOnly(today) }, to: { gte: dateOnly(today) } },
      orderBy: [{ to: "asc" }],
      take: 20,
      select: { id: true, to: true, staff: { select: { nameBn: true, nameEn: true } }, type: { select: { nameBn: true, nameEn: true } } },
    }),
  ]);
  return { pending, onLeave: onLeave.map((r) => ({ ...r, to: ymdOf(r.to) })) };
}
