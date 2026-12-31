// T28 "তথ্য সংগ্রহ": the children who already study here, typed in by their own families.
// The office switches a class's form on; the link (or its QR code) opens it without logging in;
// the family sends the child with the section and roll they have now and gets an entry number and
// a secret link to their own copy, where they can correct it until the office has approved it.
// Nothing here is a student: approveEntries() makes them, one by one, through admitStudent() —
// the same rules, limits and Student ID as any admission.
// What the family sees never tells about another child: a taken roll says only that it is taken.
import "server-only";
import { randomBytes, randomInt } from "node:crypto";
import { Prisma, type StudentEntryStatus } from "@prisma/client";
import { normalizeBdPhone } from "@/lib/bangla";
import { dateOnly, ymdOf } from "@/lib/dates";
import { db } from "@/lib/db";
import { electiveOffer } from "@/server/academic/elective-offer";
import { sessionTypeOf } from "@/server/academic/teachers";
import { PHOTO_MAX_CHARS, PHOTO_PREFIX } from "@/server/admission/admission-schema";
import { audit } from "@/server/audit";
import { nextNumber } from "@/server/db/counters";
import type { SchoolDb } from "@/server/db/school-db";
import { schoolSubscriptionAt } from "@/server/school/subscription-access";
import { getFileStore } from "@/server/storage";
import { cleanImage } from "@/server/storage/images";
import { admitStudent } from "./admission";
import { admissionWarnings, type AdmissionInput, type AdmissionWarning } from "./admission-schema";
import { checkEnrollment } from "./enrollment-check";
import {
  APPROVE_MAX, approvalNeeds, doubleRolls, ENTRY_PER_FORM, ENTRY_PER_IP_HOUR, entryErrors, entryNeeds, type EntryValues, formOpen, NOTE_MAX, parseEntry, parseEntryNo, readValues,
} from "./entry-schema";
import { checkPhoneProof, ENTRY_PER_PHONE, oddName, PER_DEVICE_MAX, PER_DEVICE_MIN, REJECT_MAX, suspectFrom } from "./entry-guard";
import { studentPlaces } from "./places";

export const ENTRY_STATUSES = ["PENDING", "RETURNED", "APPROVED", "REJECTED"] as const satisfies readonly StudentEntryStatus[];

/** The secret in a class's link: short enough to type from the poster, no letters that look alike. */
const LETTERS = "abcdefghjkmnpqrstuvwxyz23456789";
const newCode = () => Array.from({ length: 12 }, () => LETTERS[randomInt(LETTERS.length)]).join("");
const CODE = /^[a-z0-9]{8,20}$/;

// ── The office: which class's form is on ───────────────────────────────

/** Every class of a session's kind (school / college) with its form and how many entries stand where. */
export async function classForms(sdb: SchoolDb, session: { id: number; type: "SCHOOL" | "COLLEGE" }) {
  const [classes, forms, counts, enrolled] = await Promise.all([
    sdb.schoolClass.findMany({ where: { isActive: true }, orderBy: { order: "asc" }, select: { id: true, nameBn: true, nameEn: true, level: true, _count: { select: { sections: { where: { isActive: true } } } } } }),
    sdb.studentEntryForm.findMany({ where: { sessionId: session.id }, select: { id: true, classId: true, code: true, isOpen: true, closesOn: true, phoneCheck: true, perDeviceDay: true } }),
    sdb.studentEntry.groupBy({ by: ["formId", "status"], where: { form: { sessionId: session.id } }, _count: { _all: true } }),
    sdb.enrollment.groupBy({ by: ["classId"], where: { sessionId: session.id, status: "ACTIVE" }, _count: { _all: true } }),
  ]);
  return classes.filter((c) => sessionTypeOf(c.level) === session.type).map(({ _count, ...c }) => {
    const form = forms.find((f) => f.classId === c.id) ?? null;
    const n = (status: StudentEntryStatus) => counts.find((x) => x.formId === form?.id && x.status === status)?._count._all ?? 0;
    return {
      ...c, sections: _count.sections, enrolled: enrolled.find((e) => e.classId === c.id)?._count._all ?? 0,
      form: form && { id: form.id, code: form.code, isOpen: form.isOpen, closesOn: form.closesOn && ymdOf(form.closesOn), phoneCheck: form.phoneCheck, perDeviceDay: form.perDeviceDay },
      counts: { PENDING: n("PENDING"), RETURNED: n("RETURNED"), APPROVED: n("APPROVED"), REJECTED: n("REJECTED") },
    };
  });
}
export type ClassFormRow = Awaited<ReturnType<typeof classForms>>[number];

type Result = { ok: true } | { ok: false; error: string };

/** Switches a class's form on (made the first time, with its link) or off, with the last day to send. */
export async function setClassForm(sdb: SchoolDb, schoolId: number, input: { sessionId: number; classId: number; isOpen: boolean; closesOn: string | null }, actorId: number): Promise<Result> {
  const [session, cls, before] = await Promise.all([
    sdb.academicSession.findUnique({ where: { id: input.sessionId }, select: { type: true, name: true } }),
    sdb.schoolClass.findUnique({ where: { id: input.classId }, select: { isActive: true, level: true, nameEn: true, _count: { select: { sections: { where: { isActive: true } } } } } }),
    sdb.studentEntryForm.findFirst({ where: { sessionId: input.sessionId, classId: input.classId }, select: { id: true, isOpen: true, closesOn: true } }),
  ]);
  if (!session || !cls?.isActive || sessionTypeOf(cls.level) !== session.type) return { ok: false, error: "class" };
  if (input.isOpen && cls._count.sections === 0) return { ok: false, error: "noSection" };
  const data = { isOpen: input.isOpen, closesOn: input.closesOn ? dateOnly(input.closesOn) : null };
  await sdb.$transaction(async (tx) => {
    const row = before
      ? await tx.studentEntryForm.update({ where: { id: before.id }, data, select: { id: true } })
      : await tx.studentEntryForm.create({ data: { schoolId, sessionId: input.sessionId, classId: input.classId, code: newCode(), ...data }, select: { id: true } });
    await audit(tx, {
      schoolId, userId: actorId, action: before ? "UPDATE" : "CREATE", entity: "StudentEntryForm", entityId: row.id,
      before: before ? { isOpen: before.isOpen, closesOn: before.closesOn && ymdOf(before.closesOn) } : undefined,
      after: { ...(before ? {} : { class: cls.nameEn, session: session.name }), isOpen: input.isOpen, closesOn: input.closesOn },
    });
  });
  return { ok: true };
}

/** A new link for a class; the old one stops working (it reached the wrong people). */
export async function renewFormCode(sdb: SchoolDb, schoolId: number, formId: number, actorId: number): Promise<Result> {
  return sdb.$transaction(async (tx) => {
    const done = await tx.studentEntryForm.updateMany({ where: { id: formId }, data: { code: newCode() } });
    if (done.count !== 1) return { ok: false, error: "notFound" };
    await audit(tx, { schoolId, userId: actorId, action: "NEW_LINK", entity: "StudentEntryForm", entityId: formId });
    return { ok: true };
  });
}

/** T28.9: the guardian's mobile proved by an SMS code before sending (each code costs the school a credit). */
export async function setPhoneCheck(sdb: SchoolDb, schoolId: number, formId: number, on: boolean, actorId: number): Promise<Result> {
  return sdb.$transaction(async (tx) => {
    const before = await tx.studentEntryForm.findUnique({ where: { id: formId }, select: { phoneCheck: true } });
    if (!before) return { ok: false, error: "notFound" };
    if (before.phoneCheck === on) return { ok: true };
    await tx.studentEntryForm.update({ where: { id: formId }, data: { phoneCheck: on } });
    await audit(tx, { schoolId, userId: actorId, action: "UPDATE", entity: "StudentEntryForm", entityId: formId, before: { phoneCheck: before.phoneCheck }, after: { phoneCheck: on } });
    return { ok: true };
  });
}

/** T28.11: how many entries one phone may send a day on this class's form (a class teacher filling for the class). */
export async function setDeviceLimit(sdb: SchoolDb, schoolId: number, formId: number, n: number, actorId: number): Promise<Result> {
  if (!Number.isInteger(n) || n < PER_DEVICE_MIN || n > PER_DEVICE_MAX) return { ok: false, error: "limit" };
  return sdb.$transaction(async (tx) => {
    const before = await tx.studentEntryForm.findUnique({ where: { id: formId }, select: { perDeviceDay: true } });
    if (!before) return { ok: false, error: "notFound" };
    if (before.perDeviceDay === n) return { ok: true };
    await tx.studentEntryForm.update({ where: { id: formId }, data: { perDeviceDay: n } });
    await audit(tx, { schoolId, userId: actorId, action: "UPDATE", entity: "StudentEntryForm", entityId: formId, before: { perDeviceDay: before.perDeviceDay }, after: { perDeviceDay: n } });
    return { ok: true };
  });
}

const formSelect = {
  id: true, code: true, isOpen: true, closesOn: true, phoneCheck: true, perDeviceDay: true, classId: true, sessionId: true,
  class: { select: { id: true, nameBn: true, nameEn: true, level: true, order: true, hasGroups: true } },
  session: { select: { id: true, name: true, startDate: true } },
} as const;

export const formById = (sdb: SchoolDb, id: number) => sdb.studentEntryForm.findUnique({ where: { id }, select: formSelect });
export const formByCode = async (sdb: SchoolDb, code: string) => (CODE.test(code) ? sdb.studentEntryForm.findUnique({ where: { code }, select: formSelect }) : null);
export type EntryForm = NonNullable<Awaited<ReturnType<typeof formById>>>;

/** What the form offers for its class: sections, groups, elective subjects. */
export async function formChoices(sdb: SchoolDb, form: EntryForm) {
  const needs = entryNeeds(form.class);
  const [sections, groups, subjects] = await Promise.all([
    sdb.section.findMany({ where: { classId: form.classId, isActive: true }, orderBy: [{ shift: "asc" }, { version: "asc" }, { name: "asc" }], select: { id: true, name: true, version: true, shift: true, groupId: true } }),
    needs.group ? sdb.group.findMany({ where: { isActive: true }, orderBy: { id: "asc" }, select: { id: true, nameBn: true, nameEn: true } }) : [],
    electiveOffer(sdb, [form.classId]),
  ]);
  return { needs, sections, groups, subjects };
}

/** May this school's families send entries now? Open (not suspended or closed) and not view-only. */
export async function entriesOnline(schoolId: number, now: Date): Promise<boolean> {
  const school = await db.school.findUnique({ where: { id: schoolId }, select: { status: true } });
  return school?.status === "ACTIVE" && !(await schoolSubscriptionAt(schoolId, now)).readOnly;
}

// ── Sending and correcting ─────────────────────────────────────────────

export type EntryResult =
  | { ok: true; id: number; token: string; entryNo: number }
  | { ok: false; error: "closed" | "fields" | "duplicate" | "tooMany" | "tooManyDevice" | "tooManyPhone" | "decided" | "busy"; errors?: Record<string, string> };
/** How a family's send came: its internet address, its phone's mark, the proof of its mobile (T28.9). */
export type FamilyBy = { family: true; ip: string | null; device?: string | null; proof?: string };

/** The guardian's mobile in an entry (as the admission rules keep it). */
const phoneOf = (d: AdmissionInput) => normalizeBdPhone(d.guardians[0]?.phone ?? "") ?? "";
type Checked = { ok: true; data: AdmissionInput } | { ok: false; errors: Record<string, string> };

/** The boxes, by the admission rules: class, section, group, subjects, a free roll, the address down to the union. */
async function checkValues(sdb: SchoolDb, form: EntryForm, values: EntryValues, now: Date): Promise<Checked> {
  const p = parseEntry(values, { sessionId: form.sessionId, admissionDate: ymdOf(form.session.startDate), needs: entryNeeds(form.class), now });
  if (!p.ok) return p;
  const wrong = (field: string, code: string): Checked => ({ ok: false, errors: entryErrors({ [field]: code }, values.guardianRelation) });
  const c = await checkEnrollment(sdb, p.data.enrollment);
  // a full section is the office's to sort out when approving, not the family's
  if (!c.ok && !c.code.startsWith("sectionFull")) return wrong(c.field, c.code);
  if (c.ok && c.cls.id !== form.classId) return wrong("enrollment.sectionId", "section");
  const places = studentPlaces(p.data.student);
  return places.ok ? p : wrong(places.field, places.code);
}

const columns = (d: AdmissionInput, values: EntryValues) => ({
  sectionId: d.enrollment.sectionId, roll: d.enrollment.roll, nameBn: d.student.nameBn, nameEn: d.student.nameEn, fatherName: d.student.fatherName ?? "",
  phone: d.guardians[0].phone, dateOfBirth: dateOnly(d.student.dateOfBirth), birthRegNo: d.student.birthRegNo, values: values as Prisma.InputJsonValue,
});

/** A new photo from the form (a small JPEG made in the browser), stored; undefined = none sent or unchanged; null = not a picture. */
async function storePhoto(schoolId: number, photo: string): Promise<string | null | undefined> {
  if (!photo.startsWith(PHOTO_PREFIX)) return undefined;
  if (photo.length > PHOTO_MAX_CHARS) return null;
  const cleaned = await cleanImage(Buffer.from(photo.slice(PHOTO_PREFIX.length), "base64"), "photo");
  if (!cleaned.ok) return null;
  const key = `schools/${schoolId}/entries/${randomBytes(9).toString("hex")}.${cleaned.ext}`;
  await getFileStore().put(key, cleaned.data);
  return key;
}
const dropPhoto = (key: string | null | undefined) => (key ? getFileStore().delete(key).catch(() => {}) : undefined);

/** The same child again: the same birth registration number, or the same place in the class with the same birthday. */
const sameChild = (formId: number, d: AdmissionInput): Prisma.StudentEntryWhereInput => ({
  formId, status: { not: "REJECTED" },
  OR: [
    ...(d.student.birthRegNo ? [{ birthRegNo: d.student.birthRegNo }] : []),
    { sectionId: d.enrollment.sectionId, roll: d.enrollment.roll, dateOfBirth: dateOnly(d.student.dateOfBirth) },
  ],
});

/**
 * One child sent in. `by` "family": from the link (the form must be open, limits per address);
 * a user id: the office typing a paper form, allowed while the form is off too.
 */
export async function submitEntry(sdb: SchoolDb, schoolId: number, form: EntryForm, values: EntryValues, photo: string, by: FamilyBy | { userId: number }, now: Date): Promise<EntryResult> {
  const family = "family" in by;
  if (family) {
    if (!formOpen(form, now) || !(await entriesOnline(schoolId, now))) return { ok: false, error: "closed" };
    const recent = by.ip ? await sdb.studentEntry.count({ where: { ip: by.ip, createdAt: { gte: new Date(now.getTime() - 3600_000) } } }) : 0;
    if (recent >= ENTRY_PER_IP_HOUR) return { ok: false, error: "tooMany" };
    const fromDevice = by.device ? await sdb.studentEntry.count({ where: { device: by.device, createdAt: { gte: new Date(now.getTime() - 24 * 3600_000) } } }) : 0;
    if (fromDevice >= form.perDeviceDay) return { ok: false, error: "tooManyDevice" };
  }
  if ((await sdb.studentEntry.count({ where: { formId: form.id } })) >= ENTRY_PER_FORM) return { ok: false, error: "tooMany" };
  const c = await checkValues(sdb, form, values, now);
  if (!c.ok) return { ok: false, error: "fields", errors: c.errors };
  if (family) {
    const phone = phoneOf(c.data);
    if (form.phoneCheck && !checkPhoneProof(schoolId, phone, by.proof ?? "", now)) return { ok: false, error: "fields", errors: { phone: "phoneCode" } };
    const onPhone = await sdb.studentEntry.count({ where: { phone, status: { not: "REJECTED" }, form: { sessionId: form.sessionId } } });
    if (onPhone >= ENTRY_PER_PHONE) return { ok: false, error: "tooManyPhone" };
  }
  if (await sdb.studentEntry.findFirst({ where: sameChild(form.id, c.data), select: { id: true } })) return { ok: false, error: "duplicate" };
  const photoKey = await storePhoto(schoolId, photo);
  if (photoKey === null) return { ok: false, error: "fields", errors: { photo: "photo" } };
  try {
    return await sdb.$transaction(async (tx) => {
      const entryNo = await nextNumber(tx, schoolId, "entry");
      const token = randomBytes(18).toString("base64url");
      const made = await tx.studentEntry.create({ data: { schoolId, formId: form.id, entryNo, token, ...columns(c.data, values), photoKey, ip: family ? by.ip : null, device: family ? (by.device ?? null) : null }, select: { id: true } });
      if (!family) await audit(tx, { schoolId, userId: by.userId, action: "CREATE", entity: "StudentEntry", entityId: made.id, after: { entryNo, nameEn: c.data.student.nameEn } });
      return { ok: true as const, id: made.id, token, entryNo };
    });
  } catch (e) {
    await dropPhoto(photoKey);
    throw e;
  }
}

/** A correction, by the family (their link) or the office. A returned entry goes back to waiting. */
export async function updateEntry(sdb: SchoolDb, schoolId: number, where: { token: string } | { id: number }, values: EntryValues, photo: string, by: { family: true; proof?: string } | { userId: number }, now: Date): Promise<EntryResult> {
  const e = await sdb.studentEntry.findUnique({ where, select: { id: true, token: true, entryNo: true, status: true, photoKey: true, nameBn: true, nameEn: true, sectionId: true, roll: true, phone: true, form: { select: formSelect } } });
  const family = "family" in by;
  if (!e || (e.status !== "PENDING" && e.status !== "RETURNED")) return { ok: false, error: "decided" };
  if (family && (!canCorrect(e, now) || !(await entriesOnline(schoolId, now)))) return { ok: false, error: "closed" };
  const c = await checkValues(sdb, e.form, values, now);
  if (!c.ok) return { ok: false, error: "fields", errors: c.errors };
  // a new mobile on a form that proves it: proved again (T28.9)
  if (family && e.form.phoneCheck && phoneOf(c.data) !== e.phone && !checkPhoneProof(schoolId, phoneOf(c.data), by.proof ?? "", now)) return { ok: false, error: "fields", errors: { phone: "phoneCode" } };
  if (await sdb.studentEntry.findFirst({ where: { ...sameChild(e.form.id, c.data), id: { not: e.id } }, select: { id: true } })) return { ok: false, error: "duplicate" };
  const photoKey = await storePhoto(schoolId, photo);
  if (photoKey === null) return { ok: false, error: "fields", errors: { photo: "photo" } };
  const next = columns(c.data, values);
  const done = await sdb.$transaction(async (tx) => {
    const r = await tx.studentEntry.updateMany({ where: { id: e.id, status: { in: ["PENDING", "RETURNED"] } }, data: { ...next, ...(photoKey ? { photoKey } : {}), status: "PENDING", note: null } });
    if (r.count && !family) {
      const pick = (x: { nameBn: string; nameEn: string; sectionId: number; roll: number; phone: string }) => ({ nameBn: x.nameBn, nameEn: x.nameEn, sectionId: x.sectionId, roll: x.roll, phone: x.phone });
      await audit(tx, { schoolId, userId: by.userId, action: "UPDATE", entity: "StudentEntry", entityId: e.id, before: pick(e), after: pick(next) });
    }
    return r.count === 1;
  });
  if (!done) {
    await dropPhoto(photoKey);
    return { ok: false, error: "decided" };
  }
  if (photoKey) await dropPhoto(e.photoKey);
  return { ok: true, id: e.id, token: e.token, entryNo: e.entryNo };
}

/** May the family still change it? While the form is open; one the office sent back, any time. */
export const canCorrect = (e: { status: StudentEntryStatus; form: { isOpen: boolean; closesOn: Date | null } }, now: Date) =>
  e.status === "RETURNED" || (e.status === "PENDING" && formOpen(e.form, now));

const entrySelect = {
  id: true, entryNo: true, token: true, status: true, sectionId: true, roll: true, nameBn: true, nameEn: true, fatherName: true, phone: true, dateOfBirth: true, birthRegNo: true,
  values: true, photoKey: true, note: true, createdAt: true, updatedAt: true, decidedAt: true, studentId: true,
  section: { select: { name: true } }, student: { select: { studentCode: true } }, form: { select: formSelect },
} as const;

export async function entryByToken(sdb: SchoolDb, token: string) {
  return /^[A-Za-z0-9_-]{20,40}$/.test(token) ? sdb.studentEntry.findUnique({ where: { token }, select: entrySelect }) : null;
}
export const entryById = (sdb: SchoolDb, formId: number, id: number) => sdb.studentEntry.findFirst({ where: { id, formId }, select: entrySelect });
export type Entry = NonNullable<Awaited<ReturnType<typeof entryById>>>;

/** "Find what I sent": the entry number and the mobile given in it, both right. Returns the token. */
export async function findEntry(sdb: SchoolDb, no: string, phone: string): Promise<string | null> {
  const entryNo = parseEntryNo(no);
  const p = normalizeBdPhone(phone);
  if (entryNo === null || !p) return null;
  return (await sdb.studentEntry.findFirst({ where: { entryNo, phone: p }, select: { token: true } }))?.token ?? null;
}

// ── The office: checking and approving ─────────────────────────────────

export type EntryFlag = "rollTwice" | "rollTaken" | "birthRegTaken" | "manyFromDevice" | "oddName" | AdmissionWarning;

/** One status of a form's entries by section and roll, each with what the office should look at. */
export async function listEntries(sdb: SchoolDb, form: EntryForm, q: { status: StudentEntryStatus; sectionId: number | null; q: string; device?: string | null }) {
  const text = q.q.trim();
  const no = parseEntryNo(text);
  const rows = await sdb.studentEntry.findMany({
    where: {
      formId: form.id, status: q.status, ...(q.sectionId ? { sectionId: q.sectionId } : {}), ...(q.device ? { device: q.device } : {}),
      ...(text ? { OR: [{ nameBn: { contains: text } }, { nameEn: { contains: text } }, { phone: { contains: normalizeBdPhone(text) ?? text } }, ...(no !== null ? [{ entryNo: no }, { roll: no }] : [])] } : {}),
    },
    orderBy: [{ sectionId: "asc" }, { roll: "asc" }, { id: "asc" }],
    take: ENTRY_PER_FORM,
    select: { id: true, entryNo: true, sectionId: true, roll: true, nameBn: true, nameEn: true, fatherName: true, phone: true, dateOfBirth: true, birthRegNo: true, photoKey: true, note: true, studentId: true, device: true, student: { select: { studentCode: true } } },
  });
  if (q.status !== "PENDING") return rows.map((r) => ({ ...r, flags: [] as EntryFlag[] }));
  const numbers = rows.flatMap((r) => (r.birthRegNo ? [r.birthRegNo] : []));
  const devices = [...new Set(rows.flatMap((r) => (r.device ? [r.device] : [])))];
  const [waiting, taken, known, perDevice] = await Promise.all([
    sdb.studentEntry.findMany({ where: { formId: form.id, status: "PENDING" }, select: { sectionId: true, roll: true } }),
    sdb.enrollment.findMany({ where: { sessionId: form.sessionId, classId: form.classId }, select: { sectionId: true, roll: true } }),
    numbers.length ? sdb.student.findMany({ where: { birthRegNo: { in: numbers } }, select: { birthRegNo: true } }) : [],
    // every form of the school: one phone sending for many classes is just as odd
    devices.length ? sdb.studentEntry.groupBy({ by: ["device"], where: { device: { in: devices }, status: { not: "REJECTED" } }, _count: { _all: true } }) : [],
  ]);
  const many = new Set(perDevice.filter((d) => d._count._all > suspectFrom(form.perDeviceDay)).map((d) => d.device));
  const twice = doubleRolls(waiting);
  const used = new Set(taken.map((t) => `${t.sectionId}:${t.roll}`));
  const inSchool = new Set(known.map((k) => k.birthRegNo));
  return rows.map((r) => {
    const at = `${r.sectionId}:${r.roll}`;
    const flags: EntryFlag[] = [
      ...(used.has(at) ? (["rollTaken"] as const) : twice.has(at) ? (["rollTwice"] as const) : []),
      ...(r.birthRegNo && inSchool.has(r.birthRegNo) ? (["birthRegTaken"] as const) : []),
      ...(r.device && many.has(r.device) ? (["manyFromDevice"] as const) : []),
      ...(oddName(r.nameBn) || oddName(r.nameEn) ? (["oddName"] as const) : []),
      ...admissionWarnings({ dateOfBirth: ymdOf(r.dateOfBirth), admissionDate: ymdOf(form.session.startDate), birthRegNo: r.birthRegNo }, form.class.order),
    ];
    return { ...r, flags };
  });
}
export type EntryRow = Awaited<ReturnType<typeof listEntries>>[number];

export type ApproveOutcome = { id: number; entryNo: number; nameBn: string; nameEn: string } & ({ ok: true; studentCode: string } | { ok: false; error: string });

/**
 * The ticked entries become students, with the section and roll the office left in the list (the
 * family's, or changed there). Each on its own: one wrong roll doesn't hold up the rest.
 */
export async function approveEntries(sdb: SchoolDb, schoolId: number, form: EntryForm, picks: readonly { id: number; sectionId: string; roll: string }[], actorId: number, now: Date): Promise<ApproveOutcome[]> {
  const out: ApproveOutcome[] = [];
  const list = picks.slice(0, APPROVE_MAX);
  const rows = await sdb.studentEntry.findMany({ where: { formId: form.id, id: { in: list.map((p) => p.id) } }, select: { id: true, entryNo: true, nameBn: true, nameEn: true, status: true, values: true } });
  for (const pick of list) {
    const e = rows.find((r) => r.id === pick.id);
    if (!e) continue;
    const who = { id: e.id, entryNo: e.entryNo, nameBn: e.nameBn, nameEn: e.nameEn };
    if (e.status !== "PENDING") {
      out.push({ ...who, ok: false, error: "entryTaken" });
      continue;
    }
    const values = { ...readValues(e.values), sectionId: pick.sectionId, roll: pick.roll };
    const p = parseEntry(values, { sessionId: form.sessionId, admissionDate: ymdOf(form.session.startDate), needs: approvalNeeds(form.class), now });
    if (!p.ok) {
      out.push({ ...who, ok: false, error: Object.values(p.errors)[0] ?? "form" });
      continue;
    }
    const section = await sdb.section.findUnique({ where: { id: p.data.enrollment.sectionId }, select: { classId: true } });
    if (section?.classId !== form.classId) {
      out.push({ ...who, ok: false, error: "section" });
      continue;
    }
    // the warnings (age, birth registration year) were beside the name in the list
    const r = await admitStudent(sdb, schoolId, p.data, actorId, { acceptWarnings: true, now, entryId: e.id }).catch((x: unknown) => {
      // someone saved the same guardian or student at this very moment: nothing was made here, trying again works
      if (x instanceof Prisma.PrismaClientKnownRequestError && x.code === "P2002") return { ok: false as const, errors: { form: "busy" } };
      throw x;
    });
    if (r.ok) out.push({ ...who, ok: true, studentCode: r.studentCode });
    else {
      const error = Object.values(r.errors)[0] ?? "form";
      out.push({ ...who, ok: false, error });
      if (error.startsWith("planLimit")) break; // the rest would fail the same way
    }
  }
  return out;
}

/** Sent back for a correction, or turned away (not ours, sent twice): the family sees the reason. REJECTED → PENDING takes it back. */
export async function decideEntry(sdb: SchoolDb, schoolId: number, formId: number, id: number, to: "RETURNED" | "REJECTED" | "PENDING", note: string, actorId: number, now: Date): Promise<Result> {
  const text = note.trim().replace(/\s+/g, " ").slice(0, NOTE_MAX);
  if (to !== "PENDING" && !text) return { ok: false, error: "note" };
  const from: StudentEntryStatus[] = to === "PENDING" ? ["REJECTED"] : ["PENDING", "RETURNED"];
  return sdb.$transaction(async (tx) => {
    const r = await tx.studentEntry.updateMany({ where: { id, formId, status: { in: from } }, data: { status: to, note: to === "PENDING" ? null : text, decidedById: actorId, decidedAt: now } });
    if (r.count !== 1) return { ok: false, error: "entryTaken" };
    await audit(tx, { schoolId, userId: actorId, action: to === "PENDING" ? "REOPEN" : to === "RETURNED" ? "RETURN" : "REJECT", entity: "StudentEntry", entityId: id, after: { status: to, note: text || null } });
    return { ok: true };
  });
}

/** T28.9: the ticked waiting or returned entries turned away together (rubbish from one phone), each with the reason and its own audit row. */
export async function rejectEntries(sdb: SchoolDb, schoolId: number, formId: number, ids: readonly number[], note: string, actorId: number, now: Date): Promise<{ ok: true; rejected: number } | { ok: false; error: "note" | "nobody" | "tooManyPicked" }> {
  const text = note.trim().replace(/\s+/g, " ").slice(0, NOTE_MAX);
  const list = [...new Set(ids)];
  if (!list.length) return { ok: false, error: "nobody" };
  if (list.length > REJECT_MAX) return { ok: false, error: "tooManyPicked" };
  if (!text) return { ok: false, error: "note" };
  return sdb.$transaction(async (tx) => {
    const open = await tx.studentEntry.findMany({ where: { formId, id: { in: list }, status: { in: ["PENDING", "RETURNED"] } }, select: { id: true } });
    const ok = open.map((o) => o.id);
    if (ok.length) {
      await tx.studentEntry.updateMany({ where: { id: { in: ok } }, data: { status: "REJECTED", note: text, decidedById: actorId, decidedAt: now } });
      await tx.auditLog.createMany({ data: ok.map((id) => ({ schoolId, userId: actorId, action: "REJECT", entity: "StudentEntry", entityId: String(id), after: { status: "REJECTED", note: text, together: ok.length }, createdAt: now })) });
    }
    return { ok: true as const, rejected: ok.length };
  });
}
