// The staff profile (PDS, T11.2): read it whole, and save each part — personal, contact,
// addresses, job, bank — and the rows of exams passed, trainings and earlier jobs. Always `sdb`:
// another school's staff (or subject, or row) is simply not found. Every change is in the AuditLog,
// readable, but never the NID or the bank account number themselves ("changed").
import "server-only";
import { Prisma, type StaffCategory } from "@prisma/client";
import { dateOnly, toDhakaYmd, ymdOf } from "@/lib/dates";
import { audit } from "@/server/audit";
import { open, seal } from "@/server/crypto/secret-box";
import type { SchoolDb } from "@/server/db/school-db";
import { placeLine, placeOk } from "@/server/geo/local";
import { ageOn, retirementOn, serviceLength, untilRetirement } from "@/server/services/staff-service";
import {
  dateProblems, forCategory, last4, MAX_ROWS, rowInFuture,
  type AddressInput, type BankInput, type ContactInput, type EducationInput, type ExperienceInput, type JobInput, type PersonalInput, type TrainingInput,
} from "./profile-schema";

export type ProfileResult = { ok: true; changed: boolean; accountChanged?: boolean } | { ok: false; errors: Record<string, string> };
const fail = (errors: Record<string, string>): ProfileResult => ({ ok: false, errors });
const day = (d: Date | null) => (d ? ymdOf(d) : null);
const dateOf = (ymd: string | null) => (ymd ? dateOnly(ymd) : null);

// ── Read ───────────────────────────────────────────────────────────────

export async function getProfile(sdb: SchoolDb, staffId: number) {
  const s = await sdb.staff.findUnique({
    where: { id: staffId },
    include: {
      mainSubject: { select: { id: true, nameBn: true, nameEn: true } },
      educations: { orderBy: [{ year: "asc" }, { id: "asc" }] },
      trainings: { orderBy: [{ fromDate: "asc" }, { id: "asc" }] },
      experiences: { orderBy: [{ fromDate: "asc" }, { id: "asc" }] },
    },
  });
  if (!s) return null;
  const { bankAccountNo, ...rest } = s; // the sealed number never leaves here (revealBankAccount does, logged)
  return {
    ...rest,
    hasBankAccount: !!bankAccountNo,
    dateOfBirth: day(s.dateOfBirth), joiningDate: day(s.joiningDate), firstJoiningDate: day(s.firstJoiningDate), retirementDate: day(s.retirementDate), mpoDate: day(s.mpoDate),
    trainings: s.trainings.map((t) => ({ ...t, fromDate: day(t.fromDate), toDate: day(t.toDate) })),
    experiences: s.experiences.map((x) => ({ ...x, fromDate: day(x.fromDate)!, toDate: day(x.toDate) })),
  };
}
export type Profile = NonNullable<Awaited<ReturnType<typeof getProfile>>>;

/** The overview's numbers: age, service so far, retirement and how long until it. */
export function profileSummary(p: Pick<Profile, "dateOfBirth" | "joiningDate" | "firstJoiningDate" | "retirementDate">, today: string) {
  const retirement = retirementOn(p.dateOfBirth, p.retirementDate);
  return {
    age: ageOn(p.dateOfBirth, today),
    service: serviceLength({ firstJoiningDate: p.firstJoiningDate, joiningDate: p.joiningDate, retirement }, today),
    retirement,
    retirementByHand: !!p.retirementDate,
    left: untilRetirement(retirement, today),
    retired: !!retirement && retirement <= today,
  };
}

const findStaff = (sdb: SchoolDb, staffId: number) =>
  sdb.staff.findUnique({
    where: { id: staffId },
    select: {
      id: true, category: true, nameEn: true, joiningDate: true,
      fatherName: true, motherName: true, dateOfBirth: true, gender: true, religion: true, bloodGroup: true, maritalStatus: true, nid: true, tin: true,
      emergencyName: true, emergencyRelation: true, emergencyPhone: true, presentAddress: true, permanentAddress: true, presentPlace: true, permanentPlace: true,
      employmentType: true, firstJoiningDate: true, retirementDate: true, mainSubjectId: true, mpo: true, mpoDate: true, ntrcaRegNo: true, ntrcaYear: true, ntrcaSubject: true,
      bankName: true, bankBranch: true, bankRouting: true, bankAccountName: true, bankAccountNo: true, bankAccountLast4: true,
    },
  });
type Found = NonNullable<Awaited<ReturnType<typeof findStaff>>>;
const notFound = fail({ form: "notFound" });

async function save(sdb: SchoolDb, schoolId: number, actorId: number, staffId: number, data: Prisma.StaffUncheckedUpdateInput, before: Record<string, unknown>, after: Record<string, unknown>): Promise<ProfileResult> {
  const changed = await sdb.$transaction(async (tx) => {
    const logged = await audit(tx, { schoolId, userId: actorId, action: "UPDATE", entity: "Staff", entityId: staffId, before, after });
    if (logged) await tx.staff.update({ where: { id: staffId }, data });
    return logged;
  });
  return { ok: true, changed };
}

// ── Personal, contact, addresses ───────────────────────────────────────

export async function savePersonal(sdb: SchoolDb, schoolId: number, staffId: number, input: PersonalInput, actorId: number, today = toDhakaYmd(new Date())): Promise<ProfileResult> {
  const s = await findStaff(sdb, staffId);
  if (!s) return notFound;
  const problems = dateProblems({ dateOfBirth: input.dateOfBirth, firstJoiningDate: day(s.firstJoiningDate), joiningDate: day(s.joiningDate), mpoDate: day(s.mpoDate), retirementDate: day(s.retirementDate), ntrcaYear: null }, today);
  if (problems.dateOfBirth) return fail({ dateOfBirth: problems.dateOfBirth });
  if (problems.firstJoiningDate === "beforeWorkAge") return fail({ dateOfBirth: "beforeFirstJob" });
  const shown = (x: Pick<Found, "fatherName" | "motherName" | "gender" | "religion" | "bloodGroup" | "maritalStatus"> & { dateOfBirth: string | null; nid: string | null; tin: string | null }) => ({
    fatherName: x.fatherName, motherName: x.motherName, dateOfBirth: x.dateOfBirth, gender: x.gender, religion: x.religion, bloodGroup: x.bloodGroup, maritalStatus: x.maritalStatus,
    // the numbers themselves stay out of the log
    nid: x.nid ? `…${x.nid.slice(-3)}` : null, tin: x.tin ? `…${x.tin.slice(-3)}` : null,
  });
  return save(sdb, schoolId, actorId, staffId, { ...input, dateOfBirth: dateOf(input.dateOfBirth) }, shown({ ...s, dateOfBirth: day(s.dateOfBirth) }), shown(input));
}

export async function saveContact(sdb: SchoolDb, schoolId: number, staffId: number, input: ContactInput, actorId: number): Promise<ProfileResult> {
  const s = await findStaff(sdb, staffId);
  if (!s) return notFound;
  const pick = (x: ContactInput) => ({ emergencyName: x.emergencyName, emergencyRelation: x.emergencyRelation, emergencyPhone: x.emergencyPhone });
  return save(sdb, schoolId, actorId, staffId, pick(input), pick(s), pick(input));
}

export async function saveAddress(sdb: SchoolDb, schoolId: number, staffId: number, input: AddressInput, actorId: number): Promise<ProfileResult> {
  const s = await findStaff(sdb, staffId);
  if (!s) return notFound;
  if (input.present && !placeOk(input.present)) return fail({ "present.union": "union" });
  if (input.permanent && input.permanent !== input.present && !placeOk(input.permanent)) return fail({ "permanent.union": "union" });
  const presentAddress = input.present ? placeLine(input.present) : input.presentAddress;
  const permanentAddress = input.permanent ? placeLine(input.permanent) : input.permanentAddress;
  return save(
    sdb, schoolId, actorId, staffId,
    { presentAddress, permanentAddress, presentPlace: input.present ?? Prisma.DbNull, permanentPlace: input.permanent ?? Prisma.DbNull },
    { presentAddress: s.presentAddress, permanentAddress: s.permanentAddress },
    { presentAddress, permanentAddress },
  );
}

// ── Job ────────────────────────────────────────────────────────────────

export async function saveJob(sdb: SchoolDb, schoolId: number, staffId: number, raw: JobInput, actorId: number, today = toDhakaYmd(new Date())): Promise<ProfileResult> {
  const s = await findStaff(sdb, staffId);
  if (!s) return notFound;
  const input = forCategory(raw, s.category as StaffCategory);
  // the subject must be this school's (sdb finds only its own); the log shows its name
  let subject: string | null = null;
  if (input.mainSubjectId) {
    const sub = await sdb.subject.findUnique({ where: { id: input.mainSubjectId }, select: { nameBn: true, code: true, paperOfId: true } });
    if (!sub || sub.paperOfId) return fail({ mainSubjectId: "mainSubject" });
    subject = `${sub.code} ${sub.nameBn}`;
  }
  const beforeSubject = s.mainSubjectId ? await sdb.subject.findUnique({ where: { id: s.mainSubjectId }, select: { nameBn: true, code: true } }) : null;
  if (!input.mpo && input.mpoDate) return fail({ mpoDate: "notMpo" });
  const problems = dateProblems({ dateOfBirth: day(s.dateOfBirth), firstJoiningDate: input.firstJoiningDate, joiningDate: day(s.joiningDate), mpoDate: input.mpoDate, retirementDate: input.retirementDate, ntrcaYear: input.ntrcaYear }, today);
  if (Object.keys(problems).length) return fail(problems);
  const before = {
    employmentType: s.employmentType, firstJoiningDate: day(s.firstJoiningDate), retirementDate: day(s.retirementDate), mainSubject: beforeSubject ? `${beforeSubject.code} ${beforeSubject.nameBn}` : null,
    mpo: s.mpo, mpoDate: day(s.mpoDate), ntrcaRegNo: s.ntrcaRegNo, ntrcaYear: s.ntrcaYear, ntrcaSubject: s.ntrcaSubject,
  };
  const after = {
    employmentType: input.employmentType, firstJoiningDate: input.firstJoiningDate, retirementDate: input.retirementDate, mainSubject: subject,
    mpo: input.mpo, mpoDate: input.mpoDate, ntrcaRegNo: input.ntrcaRegNo, ntrcaYear: input.ntrcaYear, ntrcaSubject: input.ntrcaSubject,
  };
  return save(
    sdb, schoolId, actorId, staffId,
    { ...input, firstJoiningDate: dateOf(input.firstJoiningDate), retirementDate: dateOf(input.retirementDate), mpoDate: dateOf(input.mpoDate) },
    before, after,
  );
}

// ── Bank (office only) ─────────────────────────────────────────────────

export async function saveBank(sdb: SchoolDb, schoolId: number, staffId: number, input: BankInput, actorId: number): Promise<ProfileResult> {
  const s = await findStaff(sdb, staffId);
  if (!s) return notFound;
  const accountChanged = !!input.bankAccountNo && (!s.bankAccountNo || open(s.bankAccountNo) !== input.bankAccountNo);
  const cleared = input.clearAccount && !input.bankAccountNo && !!s.bankAccountNo;
  const shown = (x: { bankName: string | null; bankBranch: string | null; bankRouting: string | null; bankAccountName: string | null }, account: string | null) => ({
    bankName: x.bankName, bankBranch: x.bankBranch, bankRouting: x.bankRouting, bankAccountName: x.bankAccountName, account,
  });
  const beforeAccount = s.bankAccountLast4 ? `••••${s.bankAccountLast4}` : null;
  const afterAccount = accountChanged ? `••••${last4(input.bankAccountNo!)} (changed)` : cleared ? null : beforeAccount;
  const r = await save(
    sdb, schoolId, actorId, staffId,
    {
      bankName: input.bankName, bankBranch: input.bankBranch, bankRouting: input.bankRouting, bankAccountName: input.bankAccountName,
      ...(accountChanged ? { bankAccountNo: seal(input.bankAccountNo!), bankAccountLast4: last4(input.bankAccountNo!) } : {}),
      ...(cleared ? { bankAccountNo: null, bankAccountLast4: null } : {}),
    },
    shown(s, beforeAccount), shown(input, afterAccount),
  );
  // T11.5: only a saved new (or removed) number says so — the SMS goes on that
  return r.ok && r.changed && (accountChanged || cleared) ? { ...r, accountChanged: true } : r;
}

/** The whole account number, for the office that needs it (logged as VIEW). */
export async function revealBankAccount(sdb: SchoolDb, schoolId: number, staffId: number, actorId: number): Promise<string | null> {
  const s = await sdb.staff.findUnique({ where: { id: staffId }, select: { bankAccountNo: true, nameEn: true } });
  if (!s?.bankAccountNo) return null;
  await audit(sdb, { schoolId, userId: actorId, action: "VIEW", entity: "StaffBankAccount", entityId: staffId, after: { staff: s.nameEn } });
  return open(s.bankAccountNo);
}

// ── Rows: exams passed, trainings, earlier jobs ─────────────────────────

export type RowKind = "education" | "training" | "experience";
const LABEL: Record<RowKind, string> = { education: "StaffEducation", training: "StaffTraining", experience: "StaffExperience" };

type RowInput = { education: EducationInput; training: TrainingInput; experience: ExperienceInput };

const rowData = <K extends RowKind>(kind: K, i: RowInput[K]) =>
  kind === "education"
    ? { ...(i as EducationInput) }
    : kind === "training"
      ? { ...(i as TrainingInput), fromDate: dateOf((i as TrainingInput).fromDate), toDate: dateOf((i as TrainingInput).toDate) }
      : { ...(i as ExperienceInput), fromDate: dateOnly((i as ExperienceInput).fromDate), toDate: dateOf((i as ExperienceInput).toDate) };

/** What the log shows for a row (readable, no ids). */
const rowShown = (kind: RowKind, r: Record<string, unknown>) => {
  const d = (v: unknown) => (v instanceof Date ? ymdOf(v) : v ?? null);
  if (kind === "education") return { exam: r.exam, institution: r.institution, subject: r.subject ?? null, year: r.year, result: `${r.resultKind} ${r.result}${r.outOf ? `/${r.outOf}` : ""}` };
  if (kind === "training") return { title: r.title, organizer: r.organizer ?? null, from: d(r.fromDate), to: d(r.toDate), days: r.days ?? null };
  return { institution: r.institution, designation: r.designation, from: d(r.fromDate), to: d(r.toDate) };
};

// typed access to the three row tables through one door
type RowTables = { staffEducation: unknown; staffTraining: unknown; staffExperience: unknown };
const table = (tx: RowTables, kind: RowKind) =>
  (kind === "education" ? tx.staffEducation : kind === "training" ? tx.staffTraining : tx.staffExperience) as {
    findFirst(a: { where: { id: number; staffId: number } }): Promise<Record<string, unknown> | null>;
    count(a: { where: { staffId: number } }): Promise<number>;
    create(a: { data: Record<string, unknown> }): Promise<{ id: number }>;
    update(a: { where: { id: number }; data: Record<string, unknown> }): Promise<unknown>;
    delete(a: { where: { id: number } }): Promise<unknown>;
  };

/** Add a row (`rowId` null) or change one of this staff member's rows. */
export async function saveRow<K extends RowKind>(sdb: SchoolDb, schoolId: number, staffId: number, kind: K, rowId: number | null, input: RowInput[K], actorId: number, today = toDhakaYmd(new Date())): Promise<ProfileResult & { rowId?: number }> {
  const s = await sdb.staff.findUnique({ where: { id: staffId }, select: { id: true } });
  if (!s) return notFound;
  if (kind !== "education") {
    const future = rowInFuture(input as TrainingInput | ExperienceInput, today);
    if (future) return fail({ [future]: "future" });
  } else if ((input as EducationInput).year > Number(today.slice(0, 4))) return fail({ year: "future" });
  const t = table(sdb, kind);
  const before = rowId ? await t.findFirst({ where: { id: rowId, staffId } }) : null;
  if (rowId && !before) return notFound;
  if (!rowId && (await t.count({ where: { staffId } })) >= MAX_ROWS) return fail({ form: "tooMany" });
  const data = rowData(kind, input);
  return sdb.$transaction(async (tx) => {
    const tt = table(tx, kind);
    if (before) {
      const logged = await audit(tx, { schoolId, userId: actorId, action: "UPDATE", entity: LABEL[kind], entityId: rowId!, before: rowShown(kind, before), after: rowShown(kind, data) });
      if (logged) await tt.update({ where: { id: rowId! }, data });
      return { ok: true as const, changed: logged, rowId: rowId! };
    }
    const row = await tt.create({ data: { ...data, schoolId, staffId } });
    await audit(tx, { schoolId, userId: actorId, action: "CREATE", entity: LABEL[kind], entityId: row.id, after: { staffId, ...rowShown(kind, data) } });
    return { ok: true as const, changed: true, rowId: row.id };
  });
}

export async function removeRow(sdb: SchoolDb, schoolId: number, staffId: number, kind: RowKind, rowId: number, actorId: number): Promise<ProfileResult> {
  const t = table(sdb, kind);
  const before = await t.findFirst({ where: { id: rowId, staffId } });
  if (!before) return notFound;
  await sdb.$transaction(async (tx) => {
    await table(tx, kind).delete({ where: { id: rowId } });
    await audit(tx, { schoolId, userId: actorId, action: "DELETE", entity: LABEL[kind], entityId: rowId, before: { staffId, ...rowShown(kind, before) } });
  });
  return { ok: true, changed: true };
}

/** The subjects a teacher's main subject is picked from (combined subjects, not their papers). */
export const subjectChoices = (sdb: SchoolDb) =>
  sdb.subject.findMany({ where: { isActive: true, paperOfId: null }, orderBy: [{ code: "asc" }], select: { id: true, code: true, nameBn: true, nameEn: true } });
