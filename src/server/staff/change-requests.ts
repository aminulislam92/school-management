// A staff member's own profile (T11.5): they ask, the office decides. What can be asked: how to reach
// them (mobile — their login too —, e-mail, emergency contact), their addresses, and their exams
// passed and trainings (add, change, remove a line). Bank details never: only the office changes
// those. Each request keeps the form as typed (`after.raw`, checked again when approved) and what
// it looks like (`before` / `after.shown`), for the office to see side by side. One waiting request
// per contact / address (a new one replaces it); at most 10 waiting. Approving applies it through
// the profile's own saves (so the same checks, the same audit log). Always `sdb`.
import "server-only";
import { Prisma, type StaffChangeKind } from "@prisma/client";
import { toDhakaYmd, ymdOf } from "@/lib/dates";
import { audit } from "@/server/audit";
import type { SchoolDb } from "@/server/db/school-db";
import { placeLine } from "@/server/geo/local";
import { addressFromRaw, EducationInput, MAX_PENDING_CHANGES, rowInFuture, SelfContactInput, TrainingInput } from "./profile-schema";
import { removeRow, saveAddress, saveContact, saveRow } from "./profile";
import { notify } from "@/server/notifications/notify";

export type ChangeOp = "set" | "add" | "edit" | "remove";
export type Shown = Record<string, string | null>;
export type AskResult = { ok: true; id: number } | { ok: false; errors: Record<string, string> };
type Raw = Record<string, string>;

const fail = (errors: Record<string, string>) => ({ ok: false as const, errors });
const d = (x: Date | null) => (x ? ymdOf(x) : null);

/** The staff row of a login (null: a login without a staff profile). */
export const ownStaff = (sdb: SchoolDb, userId: number) => sdb.staff.findFirst({ where: { userId }, select: { id: true, nameEn: true, isActive: true } });

const contactShown = (x: { phone: string; email: string | null; emergencyName: string | null; emergencyRelation: string | null; emergencyPhone: string | null }): Shown => ({
  phone: x.phone, email: x.email,
  emergency: x.emergencyName ? `${x.emergencyName}${x.emergencyRelation ? ` (${x.emergencyRelation})` : ""}, ${x.emergencyPhone ?? ""}` : null,
});
const eduShown = (e: { exam: string; institution: string; subject: string | null; year: number; resultKind: string; result: string; outOf: number | null }): Shown => ({
  exam: e.exam, institution: e.institution, subject: e.subject, year: String(e.year), result: `${e.resultKind}:${e.result}${e.outOf ? `/${e.outOf}` : ""}`,
});
const trainingShown = (t: { title: string; organizer: string | null; fromDate: string | null; toDate: string | null; days: number | null }): Shown => ({
  title: t.title, organizer: t.organizer, fromDate: t.fromDate, toDate: t.toDate, days: t.days ? String(t.days) : null,
});

/** Check a request as typed; what it will look like. */
async function check(sdb: SchoolDb, staffId: number, kind: StaffChangeKind, op: ChangeOp, rowId: number | null, raw: Raw, today: string): Promise<{ ok: true; before: Shown | null; shown: Shown | null } | { ok: false; errors: Record<string, string> }> {
  const issues = (e: { issues: { path: PropertyKey[]; message: string }[] }) => Object.fromEntries(e.issues.map((i) => [i.path.map(String).join("."), i.message]));
  if (kind === "CONTACT" || kind === "ADDRESS") {
    if (op !== "set") return fail({ form: "notFound" });
    const s = await sdb.staff.findUniqueOrThrow({ where: { id: staffId }, select: { phone: true, email: true, emergencyName: true, emergencyRelation: true, emergencyPhone: true, presentAddress: true, permanentAddress: true } });
    if (kind === "CONTACT") {
      const p = SelfContactInput.safeParse(raw);
      if (!p.success) return fail(issues(p.error));
      const before = contactShown(s);
      const shown = contactShown(p.data);
      if (JSON.stringify(before) === JSON.stringify(shown)) return fail({ form: "same" });
      return { ok: true, before, shown };
    }
    const p = addressFromRaw(raw);
    if (!p.success) return fail(issues(p.error));
    const shown = { presentAddress: p.data.present ? placeLine(p.data.present) : p.data.presentAddress, permanentAddress: p.data.permanent ? placeLine(p.data.permanent) : p.data.permanentAddress };
    const before = { presentAddress: s.presentAddress, permanentAddress: s.permanentAddress };
    if (JSON.stringify(before) === JSON.stringify(shown)) return fail({ form: "same" });
    return { ok: true, before, shown };
  }
  if (op === "set") return fail({ form: "notFound" });
  let before: Shown | null = null;
  if (op !== "add") {
    if (!rowId) return fail({ form: "notFound" });
    if (kind === "EDUCATION") {
      const r = await sdb.staffEducation.findFirst({ where: { id: rowId, staffId } });
      if (!r) return fail({ form: "notFound" });
      before = eduShown(r);
    } else {
      const r = await sdb.staffTraining.findFirst({ where: { id: rowId, staffId } });
      if (!r) return fail({ form: "notFound" });
      before = trainingShown({ ...r, fromDate: d(r.fromDate), toDate: d(r.toDate) });
    }
  }
  if (op === "remove") return { ok: true, before, shown: null };
  if (kind === "EDUCATION") {
    const p = EducationInput.safeParse(raw);
    if (!p.success) return fail(issues(p.error));
    if (p.data.year > Number(today.slice(0, 4))) return fail({ year: "future" });
    return { ok: true, before, shown: eduShown(p.data) };
  }
  const p = TrainingInput.safeParse(raw);
  if (!p.success) return fail(issues(p.error));
  const future = rowInFuture(p.data, today);
  if (future) return fail({ [future]: "future" });
  return { ok: true, before, shown: trainingShown(p.data) };
}

/** A staff member asks for a change (their own staff row: the caller found it from their login). */
export async function askChange(sdb: SchoolDb, schoolId: number, staffId: number, userId: number, kind: StaffChangeKind, op: ChangeOp, rowId: number | null, raw: Raw, today = toDhakaYmd(new Date())): Promise<AskResult> {
  const c = await check(sdb, staffId, kind, op, rowId, raw, today);
  if (!c.ok) return c;
  const waiting = await sdb.staffChangeRequest.findMany({ where: { staffId, status: "PENDING" }, select: { id: true, kind: true, op: true, rowId: true } });
  // the same thing asked again replaces the one waiting
  const replaced = waiting.filter((w) => w.kind === kind && (op === "set" || (w.rowId !== null && w.rowId === rowId)));
  if (waiting.length - replaced.length >= MAX_PENDING_CHANGES) return fail({ form: "tooManyAsks" });
  const who = await sdb.staff.findUnique({ where: { id: staffId }, select: { nameBn: true, nameEn: true } });
  return sdb.$transaction(async (tx) => {
    if (replaced.length) await tx.staffChangeRequest.updateMany({ where: { id: { in: replaced.map((r) => r.id) } }, data: { status: "WITHDRAWN", decidedAt: new Date(), note: "replaced" } });
    const r = await tx.staffChangeRequest.create({
      data: { schoolId, staffId, kind, op, rowId: op === "add" ? null : rowId, before: (c.before ?? Prisma.DbNull) as Prisma.InputJsonValue, after: (op === "remove" ? Prisma.DbNull : { raw, shown: c.shown }) as Prisma.InputJsonValue, requestedById: userId },
      select: { id: true },
    });
    await audit(tx, { schoolId, userId, action: "CREATE", entity: "StaffChangeRequest", entityId: r.id, after: { kind, op, ...(c.shown ?? {}) } });
    // T14.3: the office (staff.manage)
    await notify(tx, { schoolId, to: { permission: "staff.manage", except: userId }, kind: "change.requested", params: { name: who?.nameBn ?? who?.nameEn ?? "" }, link: "/admin/staff/requests", refKey: `change:${r.id}` });
    return { ok: true as const, id: r.id };
  });
}

export async function withdrawChange(sdb: SchoolDb, schoolId: number, staffId: number, requestId: number, userId: number): Promise<{ ok: boolean }> {
  const n = await sdb.staffChangeRequest.updateMany({ where: { id: requestId, staffId, status: "PENDING" }, data: { status: "WITHDRAWN", decidedAt: new Date() } });
  if (n.count) await audit(sdb, { schoolId, userId, action: "UPDATE", entity: "StaffChangeRequest", entityId: requestId, before: { status: "PENDING" }, after: { status: "WITHDRAWN" } });
  return { ok: n.count > 0 };
}

const rawOf = (after: unknown): Raw => (after && typeof after === "object" && "raw" in after ? ((after as { raw: Raw }).raw ?? {}) : {});

/** The mobile and e-mail change their login's too (the same checks as the office's staff form). */
async function applyContact(sdb: SchoolDb, schoolId: number, staffId: number, raw: Raw, actorId: number): Promise<{ ok: true } | { ok: false; errors: Record<string, string> }> {
  const p = SelfContactInput.safeParse(raw);
  if (!p.success) return fail({ form: "changed" });
  const c = p.data;
  const s = await sdb.staff.findUniqueOrThrow({ where: { id: staffId }, select: { phone: true, email: true, userId: true } });
  if (c.phone !== s.phone && (await sdb.staff.findFirst({ where: { phone: c.phone, id: { not: staffId } }, select: { id: true } }))) return fail({ phone: "phoneTaken" });
  if (s.userId) {
    const other = await sdb.user.findFirst({ where: { id: { not: s.userId }, OR: [{ phone: c.phone }, ...(c.email ? [{ email: c.email }] : [])] }, select: { phone: true } });
    if (other) return fail({ [other.phone === c.phone ? "phone" : "email"]: other.phone === c.phone ? "phoneTaken" : "emailTaken" });
  }
  await sdb.$transaction(async (tx) => {
    const logged = await audit(tx, { schoolId, userId: actorId, action: "UPDATE", entity: "Staff", entityId: staffId, before: { phone: s.phone, email: s.email }, after: { phone: c.phone, email: c.email } });
    if (logged) {
      await tx.staff.update({ where: { id: staffId }, data: { phone: c.phone, email: c.email } });
      if (s.userId) await tx.user.update({ where: { id: s.userId }, data: { phone: c.phone, email: c.email } });
    }
  });
  const r = await saveContact(sdb, schoolId, staffId, { emergencyName: c.emergencyName, emergencyRelation: c.emergencyRelation, emergencyPhone: c.emergencyPhone }, actorId);
  return r.ok ? { ok: true } : fail(r.errors);
}

/**
 * The office decides. Approving applies the change (checked again: things may have changed since);
 * if it can't be applied the request stays waiting and the reason comes back.
 */
export async function decideChange(sdb: SchoolDb, schoolId: number, requestId: number, approve: boolean, note: string | null, actorId: number, now = new Date()): Promise<{ ok: true } | { ok: false; errors: Record<string, string> }> {
  const r = await sdb.staffChangeRequest.findUnique({ where: { id: requestId }, select: { id: true, staffId: true, kind: true, op: true, rowId: true, after: true, status: true, requestedById: true } });
  if (!r || r.status !== "PENDING") return fail({ form: "notFound" });
  // letters, not characters: a Bangla vowel sign counts apart ("না" is 2 characters but 1 letter)
  if (!approve && (!note || [...note].filter((ch) => /[\p{L}\p{N}]/u.test(ch)).length < 3)) return fail({ note: "reason" });
  if (approve) {
    const raw = rawOf(r.after);
    const today = toDhakaYmd(now);
    let applied: { ok: boolean; errors?: Record<string, string> };
    if (r.kind === "CONTACT") applied = await applyContact(sdb, schoolId, r.staffId, raw, actorId);
    else if (r.kind === "ADDRESS") {
      const p = addressFromRaw(raw);
      applied = p.success ? await saveAddress(sdb, schoolId, r.staffId, p.data, actorId) : fail({ form: "changed" });
    } else {
      const kind = r.kind === "EDUCATION" ? "education" : "training";
      if (r.op === "remove") applied = await removeRow(sdb, schoolId, r.staffId, kind, r.rowId!, actorId);
      else {
        const p = (kind === "education" ? EducationInput : TrainingInput).safeParse(raw);
        applied = p.success ? await saveRow(sdb, schoolId, r.staffId, kind, r.op === "edit" ? r.rowId : null, p.data as never, actorId, today) : fail({ form: "changed" });
      }
      if (!applied.ok && applied.errors?.form === "notFound") applied = fail({ form: "rowGone" });
    }
    if (!applied.ok) return fail(applied.errors ?? { form: "changed" });
  }
  await sdb.$transaction(async (tx) => {
    await tx.staffChangeRequest.update({ where: { id: r.id }, data: { status: approve ? "APPROVED" : "DECLINED", note: approve ? null : note, decidedById: actorId, decidedAt: now } });
    await audit(tx, { schoolId, userId: actorId, action: "UPDATE", entity: "StaffChangeRequest", entityId: r.id, before: { status: "PENDING" }, after: { status: approve ? "APPROVED" : "DECLINED", kind: r.kind, op: r.op, ...(note ? { note } : {}) } });
    // T14.3: the answer → who asked
    await notify(tx, { schoolId, to: { userIds: [r.requestedById], except: actorId }, kind: "change.decided", params: { status: approve ? "APPROVED" : "DECLINED" }, link: "/admin/my-profile", refKey: `change-decided:${r.id}` });
  });
  return { ok: true };
}

const listSelect = {
  id: true, kind: true, op: true, rowId: true, before: true, after: true, status: true, note: true, createdAt: true, decidedAt: true,
  staff: { select: { id: true, nameBn: true, nameEn: true, designation: true } },
  decidedBy: { select: { staff: { select: { nameBn: true, nameEn: true } }, email: true } },
} as const;

const view = <T extends { after: unknown; before: unknown }>(r: T) => ({ ...r, before: (r.before ?? null) as Shown | null, after: r.after && typeof r.after === "object" && "shown" in r.after ? ((r.after as { shown: Shown }).shown ?? null) : null });

/** The office's list: waiting first (oldest first), then the last decided. */
export async function listChanges(sdb: SchoolDb, opts: { staffId?: number; decided?: number } = {}) {
  const where = opts.staffId ? { staffId: opts.staffId } : {};
  const [waiting, decided] = await Promise.all([
    sdb.staffChangeRequest.findMany({ where: { ...where, status: "PENDING" }, orderBy: { id: "asc" }, select: listSelect }),
    sdb.staffChangeRequest.findMany({ where: { ...where, status: { in: ["APPROVED", "DECLINED"] } }, orderBy: { decidedAt: "desc" }, take: opts.decided ?? 30, select: listSelect }),
  ]);
  return { waiting: waiting.map(view), decided: decided.map(view) };
}

/** A staff member's own requests (the last 30). */
export async function myChanges(sdb: SchoolDb, staffId: number) {
  const rows = await sdb.staffChangeRequest.findMany({ where: { staffId, status: { not: "WITHDRAWN" } }, orderBy: { id: "desc" }, take: 30, select: listSelect });
  return rows.map(view);
}

export const pendingChanges = (sdb: SchoolDb, staffId?: number) => sdb.staffChangeRequest.count({ where: { status: "PENDING", ...(staffId ? { staffId } : {}) } });
