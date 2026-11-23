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
//   years     a year's balance counts the school days of each leave that fall in it (a leave
//             across New Year is split), plus the "জের" (LeaveOpening); the quota is the type's,
//             cut in the joining year when the type prorates (effectiveQuota)
//   register  one person's year month by month, like the paper register (leaveRegisterOf)
// Every change goes to the audit log.
import "server-only";
import type { LeaveStatus, Prisma } from "@prisma/client";
import { addDays, dateOnly, ymdOf } from "@/lib/dates";
import { audit } from "@/server/audit";
import type { SchoolDb } from "@/server/db/school-db";
import { offDays } from "@/server/school/off-days";
import { canCancel, daysWithin, effectiveQuota, leaveBalances, leaveDays, leaveRegister, overQuota, yearsOf, type LeaveInput, type LeaveTypeInput } from "./leave-schema";
import { notify } from "@/server/notifications/notify";

export * from "./leave-schema";

type Tx = Parameters<Parameters<SchoolDb["$transaction"]>[0]>[0];
type Result = { ok: true; id?: number } | { ok: false; error: string; field?: string };

const yearSpan = (year: number) => ({ from: `${year}-01-01`, to: `${year}-12-31` });
/** Requests with at least one day in the year. */
const inYear = (year: number) => ({ from: { lte: dateOnly(`${year}-12-31`) }, to: { gte: dateOnly(`${year}-01-01`) } });
const typeLabel = (t: { nameEn: string }) => t.nameEn;

// ── Leave types ───────────────────────────────────────────────────────────

export async function listLeaveTypes(sdb: SchoolDb, activeOnly = false) {
  const rows = await sdb.leaveType.findMany({
    where: activeOnly ? { isActive: true } : {},
    orderBy: [{ isActive: "desc" }, { sortOrder: "asc" }, { id: "asc" }],
    select: { id: true, nameBn: true, nameEn: true, daysPerYear: true, isActive: true, sortOrder: true, prorateFirstYear: true, _count: { select: { requests: true, openings: true } } },
  });
  return rows.map(({ _count, ...t }) => ({ ...t, used: _count.requests + _count.openings > 0 }));
}
export type LeaveTypeRow = Awaited<ReturnType<typeof listLeaveTypes>>[number];

export async function saveLeaveType(sdb: SchoolDb, schoolId: number, id: number | null, input: LeaveTypeInput, actorId: number): Promise<Result> {
  const before = id ? await sdb.leaveType.findUnique({ where: { id }, select: { nameBn: true, nameEn: true, daysPerYear: true, sortOrder: true, prorateFirstYear: true } }) : null;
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

const staffSelect = { id: true, nameBn: true, nameEn: true, designation: true, isActive: true, userId: true, joiningDate: true } as const;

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

/** Days off and holidays of the years a set of ranges touch (one query). */
async function offFor(sdb: SchoolDb, years: number[]) {
  if (years.length === 0) return new Map<string, unknown>();
  return offDays(sdb, `${Math.min(...years)}-01-01`, `${Math.max(...years)}-12-31`);
}

/** Leave taken before the app, by type, for one person and year. */
async function openingOf(sdb: SchoolDb, staffId: number, year: number): Promise<Record<number, number>> {
  const rows = await sdb.leaveOpening.findMany({ where: { staffId, year }, select: { typeId: true, days: true } });
  return Object.fromEntries(rows.map((r) => [r.typeId, r.days]));
}

/**
 * Days past the quota if this range of `type` were approved for this person: per year it
 * touches, (opening + approved days in that year + this range's days in it) − that year's quota.
 */
async function overFor(
  sdb: SchoolDb,
  staff: { id: number; joiningDate: Date | null },
  type: { id: number; daysPerYear: number | null; prorateFirstYear: boolean },
  range: { from: string; to: string },
  notId?: number,
): Promise<number> {
  if (type.daysPerYear === null) return 0;
  const years = yearsOf(range.from, range.to);
  const [off, approved] = await Promise.all([
    offFor(sdb, years),
    sdb.leaveRequest.findMany({
      where: { staffId: staff.id, typeId: type.id, status: "APPROVED", OR: years.map(inYear), ...(notId ? { id: { not: notId } } : {}) },
      select: { from: true, to: true },
    }),
  ]);
  let over = 0;
  for (const y of years) {
    const quota = effectiveQuota(type.daysPerYear, type.prorateFirstYear, staff.joiningDate ? ymdOf(staff.joiningDate) : null, y)!;
    const opening = (await openingOf(sdb, staff.id, y))[type.id] ?? 0;
    const taken = opening + approved.reduce((a, r) => a + daysWithin({ from: ymdOf(r.from), to: ymdOf(r.to) }, yearSpan(y), off), 0);
    over += overQuota(quota, taken, daysWithin(range, yearSpan(y), off));
  }
  return over;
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
    sdb.leaveType.findUnique({ where: { id: input.typeId }, select: { id: true, nameEn: true, isActive: true, daysPerYear: true, prorateFirstYear: true } }),
  ]);
  if (!staff || !staff.isActive) return { ok: false, error: "staff", field: "staffId" };
  if (!type || !type.isActive) return { ok: false, error: "type", field: "typeId" };
  const days = await countLeaveDays(sdb, input.from, input.to);
  if (days === 0) return { ok: false, error: "noSchoolDays", field: "to" };
  if (await clash(sdb, staffId, input.from, input.to, ["PENDING", "APPROVED"])) return { ok: false, error: "overlap", field: "from" };
  const over = await overFor(sdb, staff, type, input);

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
    // T14.3: a request waits → those who approve; entered as approved by the office → the person
    if (approve) {
      if (staff.userId) await notify(tx, { schoolId, to: { userIds: [staff.userId], except: actorId }, kind: "leave.decided", params: { status: "APPROVED" }, link: "/admin/leave", refKey: `leave-decided:${r.id}` });
    } else {
      await notify(tx, { schoolId, to: { permission: "leave.approve", except: actorId }, kind: "leave.requested", params: { name: staff.nameBn ?? staff.nameEn }, link: "/admin/leave/requests", refKey: `leave:${r.id}` });
    }
    return r.id;
  });
  return { ok: true, id, days, over, approved: approve };
}

const requestSelect = {
  id: true, staffId: true, typeId: true, from: true, to: true, days: true, status: true, reason: true, note: true, requestedById: true,
  staff: { select: { id: true, nameEn: true, userId: true, joiningDate: true } },
  type: { select: { id: true, nameEn: true, daysPerYear: true, prorateFirstYear: true } },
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
    over = await overFor(sdb, r.staff, r.type, { from, to }, r.id);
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
    // T14.3: the answer → the person
    if (r.staff.userId) await notify(tx, { schoolId, to: { userIds: [r.staff.userId], except: actorId }, kind: "leave.decided", params: { status }, link: "/admin/leave", refKey: `leave-decided:${r.id}` });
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
  staff: { select: { nameBn: true, nameEn: true, designation: true, userId: true, joiningDate: true } },
  type: { select: { nameBn: true, nameEn: true, daysPerYear: true, prorateFirstYear: true } },
  requestedBy: { select: { phone: true, email: true, staff: { select: { nameBn: true, nameEn: true } } } },
  decidedBy: { select: { phone: true, email: true, staff: { select: { nameBn: true, nameEn: true } } } },
} satisfies Prisma.LeaveRequestSelect;

function rowOf(r: Prisma.LeaveRequestGetPayload<{ select: typeof listSelect }>) {
  return { ...r, from: ymdOf(r.from), to: ymdOf(r.to) };
}
export type LeaveRow = ReturnType<typeof rowOf>;

/** The year's quota of each type for someone who joined on `joining`. */
const withQuota = <T extends { daysPerYear: number | null; prorateFirstYear: boolean }>(types: T[], joining: Date | null, year: number) =>
  types.map((t) => ({ ...t, daysPerYear: effectiveQuota(t.daysPerYear, t.prorateFirstYear, joining ? ymdOf(joining) : null, year) }));

/** One staff member's year: their requests (and any still waiting) and the balance per type. */
export async function myLeave(sdb: SchoolDb, staffId: number, year: number) {
  const [types, rows, staff, opening, off] = await Promise.all([
    listLeaveTypes(sdb),
    sdb.leaveRequest.findMany({ where: { staffId, OR: [inYear(year), { status: "PENDING" }] }, orderBy: [{ from: "desc" }, { id: "desc" }], select: listSelect }),
    sdb.staff.findUnique({ where: { id: staffId }, select: { joiningDate: true } }),
    openingOf(sdb, staffId, year),
    offFor(sdb, [year]),
  ]);
  const requests = rows.map(rowOf);
  const thisYear = requests.map((r) => ({ ...r, days: daysWithin(r, yearSpan(year), off) })).filter((r) => r.days > 0);
  const shown = withQuota(types.filter((t) => t.isActive || thisYear.some((r) => r.typeId === t.id) || opening[t.id]), staff?.joiningDate ?? null, year);
  return { types: shown, requests, balances: leaveBalances(shown, thisYear, opening) };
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
      ...(f.status === "PENDING" ? {} : inYear(f.year)),
    },
    orderBy: [{ from: "desc" }, { id: "desc" }],
    take: 500,
    select: listSelect,
  });
  const list = await Promise.all(
    rows.map(rowOf).map(async (r) => ({
      ...r,
      over: r.status === "PENDING" ? await overFor(sdb, { id: r.staffId, joiningDate: r.staff.joiningDate }, { id: r.typeId, ...r.type }, r, r.id) : 0,
    })),
  );
  return [...list.filter((r) => r.status === "PENDING").reverse(), ...list.filter((r) => r.status !== "PENDING")];
}

/** Everyone's year: one row per active staff member (and anyone with leave that year), per type. */
export async function leaveBalanceSheet(sdb: SchoolDb, year: number) {
  const [types, rows, openings, off] = await Promise.all([
    listLeaveTypes(sdb),
    sdb.leaveRequest.findMany({ where: { ...inYear(year), status: { in: ["APPROVED", "PENDING"] } }, select: { staffId: true, typeId: true, status: true, from: true, to: true } }),
    sdb.leaveOpening.findMany({ where: { year }, select: { staffId: true, typeId: true, days: true } }),
    offFor(sdb, [year]),
  ]);
  const inThisYear = rows.map((r) => ({ ...r, days: daysWithin({ from: ymdOf(r.from), to: ymdOf(r.to) }, yearSpan(year), off) })).filter((r) => r.days > 0);
  const staff = await sdb.staff.findMany({
    where: { OR: [{ isActive: true }, { id: { in: [...new Set([...inThisYear.map((r) => r.staffId), ...openings.map((o) => o.staffId)])] } }] },
    orderBy: [{ nameEn: "asc" }],
    select: { id: true, nameBn: true, nameEn: true, designation: true, isActive: true, joiningDate: true },
  });
  const shown = types.filter((t) => t.isActive || inThisYear.some((r) => r.typeId === t.id) || openings.some((o) => o.typeId === t.id));
  return {
    types: shown,
    staff: staff.map((s) => {
      const opening = Object.fromEntries(openings.filter((o) => o.staffId === s.id).map((o) => [o.typeId, o.days]));
      const b = leaveBalances(withQuota(shown, s.joiningDate, year), inThisYear.filter((r) => r.staffId === s.id), opening);
      return { ...s, balances: b, taken: b.reduce((a, x) => a + x.taken, 0) };
    }),
  };
}

// ── The register (T8.7) ───────────────────────────────────────────────────

const who = (u: { phone: string | null; email: string | null; staff: { nameBn: string | null; nameEn: string } | null } | null) =>
  u ? { nameBn: u.staff?.nameBn ?? null, nameEn: u.staff?.nameEn ?? u.phone ?? u.email ?? "" } : null;

/**
 * One staff member's year as the paper register: details, the kinds of leave with the year's
 * quota, the opening ("জের"), every month (leave dates cut to it, start / taken / left) and the
 * total. Waiting requests are listed apart (not counted). null = no such staff member.
 */
export async function leaveRegisterOf(sdb: SchoolDb, staffId: number, year: number) {
  const staff = await sdb.staff.findUnique({
    where: { id: staffId },
    select: { id: true, nameBn: true, nameEn: true, designation: true, grade: true, indexNo: true, qualification: true, joiningDate: true, phone: true, isActive: true, userId: true },
  });
  if (!staff) return null;
  const [types, rows, openingRows, off] = await Promise.all([
    listLeaveTypes(sdb),
    sdb.leaveRequest.findMany({ where: { staffId, status: { in: ["APPROVED", "PENDING"] }, ...inYear(year) }, orderBy: [{ from: "asc" }, { id: "asc" }], select: listSelect }),
    sdb.leaveOpening.findMany({ where: { staffId, year }, select: { typeId: true, days: true, note: true } }),
    offFor(sdb, [year]),
  ]);
  const requests = rows.map(rowOf);
  const opening = Object.fromEntries(openingRows.map((o) => [o.typeId, o.days]));
  const approved = requests.filter((r) => r.status === "APPROVED");
  const shown = withQuota(types.filter((t) => t.isActive || approved.some((r) => r.typeId === t.id) || opening[t.id]), staff.joiningDate, year);
  const deciders = Object.fromEntries(approved.map((r) => [r.id, who(r.decidedBy)]));
  const reg = leaveRegister(
    year,
    shown.map((t) => ({ id: t.id, quota: t.daysPerYear })),
    opening,
    approved.map((r) => ({ id: r.id, typeId: r.typeId, from: r.from, to: r.to, by: null })),
    off,
  );
  return {
    staff: { ...staff, joiningDate: staff.joiningDate ? ymdOf(staff.joiningDate) : null },
    year,
    types: shown,
    openingNotes: Object.fromEntries(openingRows.filter((o) => o.note).map((o) => [o.typeId, o.note!])),
    ...reg,
    deciders,
    waiting: requests.filter((r) => r.status === "PENDING"),
  };
}
export type LeaveRegister = NonNullable<Awaited<ReturnType<typeof leaveRegisterOf>>>;

/**
 * The admin sets the "জের": days of each type taken in `year` before the school used the app.
 * `days`: typeId → number (0 removes it). Only active types or ones already set.
 */
export async function saveLeaveOpenings(
  sdb: SchoolDb,
  schoolId: number,
  staffId: number,
  year: number,
  days: Record<number, number>,
  note: string | null,
  actorId: number,
): Promise<Result & { changed?: number }> {
  const staff = await sdb.staff.findUnique({ where: { id: staffId }, select: { id: true, nameEn: true } });
  if (!staff) return { ok: false, error: "staff" };
  const [types, existing] = await Promise.all([
    sdb.leaveType.findMany({ where: { id: { in: Object.keys(days).map(Number) } }, select: { id: true, nameEn: true } }),
    sdb.leaveOpening.findMany({ where: { staffId, year }, select: { id: true, typeId: true, days: true } }),
  ]);
  if (types.length !== Object.keys(days).length) return { ok: false, error: "type" };
  if (Object.values(days).some((d) => !Number.isInteger(d) || d < 0 || d > 366)) return { ok: false, error: "openingDays" };
  const name = new Map(types.map((t) => [t.id, t.nameEn]));
  const was = new Map(existing.map((e) => [e.typeId, e]));
  const changes = Object.entries(days).map(([k, d]) => ({ typeId: Number(k), days: d })).filter((c) => (was.get(c.typeId)?.days ?? 0) !== c.days);
  if (changes.length === 0) return { ok: true, changed: 0 };
  await sdb.$transaction(async (tx) => {
    for (const c of changes) {
      const old = was.get(c.typeId);
      if (c.days === 0) await tx.leaveOpening.delete({ where: { id: old!.id } });
      else if (old) await tx.leaveOpening.update({ where: { id: old.id }, data: { days: c.days, note, createdById: actorId } });
      else await tx.leaveOpening.create({ data: { schoolId, staffId, typeId: c.typeId, year, days: c.days, note, createdById: actorId } });
    }
    await audit(tx, {
      schoolId, userId: actorId, action: "LEAVE_OPENING", entity: "LeaveOpening", entityId: `${staff.nameEn} #${staffId} ${year}`,
      before: Object.fromEntries(changes.map((c) => [name.get(c.typeId)!, was.get(c.typeId)?.days ?? 0])),
      after: { ...Object.fromEntries(changes.map((c) => [name.get(c.typeId)!, c.days])), ...(note ? { note } : {}) },
    });
  });
  return { ok: true, changed: changes.length };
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
