"use server";

// The staff profile's forms (T11.2): the office (staff.manage). Each action is bound to the staff
// id on the page (and a row's id); the service checks they belong to this school (sdb).
import { revalidatePath } from "next/cache";
import { getSchoolDb } from "@/lib/tenant";
import { bankChangedSms, tryAutoSms } from "@/server/sms/auto";
import { assertPermission } from "@/server/auth/dal";
import {
  addressFromForm, BankInput, ContactInput, EducationInput, ExperienceInput, fields, issues, JobInput, PersonalInput, TrainingInput,
} from "./profile-schema";
import { removeStaffDocument } from "./documents";
import { removeRow, revealBankAccount, saveAddress, saveBank, saveContact, saveJob, savePersonal, saveRow, type ProfileResult, type RowKind } from "./profile";

export type ProfileState = { errors?: Record<string, string>; values?: Record<string, string>; saved?: "saved" | "unchanged" | "requested"; at?: number; account?: string };

const PERSONAL = ["fatherName", "motherName", "dateOfBirth", "gender", "religion", "bloodGroup", "maritalStatus", "nid", "tin"] as const;
const CONTACT = ["emergencyName", "emergencyRelation", "emergencyPhone"] as const;
const JOB = ["employmentType", "firstJoiningDate", "retirementDate", "mainSubjectId", "mpoDate", "ntrcaRegNo", "ntrcaYear", "ntrcaSubject"] as const;
const BANK = ["bankName", "bankBranch", "bankRouting", "bankAccountName"] as const; // the number is never sent back
const ROW: Record<RowKind, readonly string[]> = {
  education: ["exam", "institution", "subject", "year", "resultKind", "result", "outOf"],
  training: ["title", "organizer", "fromDate", "toDate", "days"],
  experience: ["institution", "designation", "fromDate", "toDate"],
};
const SCHEMA = { education: EducationInput, training: TrainingInput, experience: ExperienceInput } as const;

async function office() {
  const user = await assertPermission("staff.manage");
  const { school, sdb } = await getSchoolDb();
  return { user, school, sdb };
}

const strings = (f: FormData, names: readonly string[]) => Object.fromEntries(names.map((k) => [k, String(f.get(k) ?? "")]));
const now = () => Date.now();

function done(staffId: number, r: ProfileResult, values: Record<string, string>): ProfileState {
  if (!r.ok) return { errors: r.errors, values, at: now() };
  revalidatePath(`/admin/staff/${staffId}`, "layout");
  return { saved: r.changed ? "saved" : "unchanged", values, at: now() };
}

export async function savePersonalAction(staffId: number, _prev: ProfileState, formData: FormData): Promise<ProfileState> {
  const { user, school, sdb } = await office();
  const values = strings(formData, PERSONAL);
  const p = PersonalInput.safeParse(values);
  if (!p.success) return { errors: issues(p.error), values, at: now() };
  return done(staffId, await savePersonal(sdb, school.id, staffId, p.data, user.id), values);
}

export async function saveContactAction(staffId: number, _prev: ProfileState, formData: FormData): Promise<ProfileState> {
  const { user, school, sdb } = await office();
  const values = strings(formData, CONTACT);
  const p = ContactInput.safeParse(values);
  if (!p.success) return { errors: issues(p.error), values, at: now() };
  return done(staffId, await saveContact(sdb, school.id, staffId, p.data, user.id), values);
}

export async function saveAddressAction(staffId: number, _prev: ProfileState, formData: FormData): Promise<ProfileState> {
  const { user, school, sdb } = await office();
  // every field as typed, so the form comes back as it was
  const values = Object.fromEntries([...formData.entries()].filter(([k]) => !k.startsWith("$")).map(([k, v]) => [k, String(v)]));
  const p = addressFromForm(formData);
  if (!p.success) {
    const errors: Record<string, string> = {};
    for (const i of p.error.issues) errors[i.path.join(".")] ??= i.message;
    return { errors, values, at: now() };
  }
  return done(staffId, await saveAddress(sdb, school.id, staffId, p.data, user.id), values);
}

export async function saveJobAction(staffId: number, _prev: ProfileState, formData: FormData): Promise<ProfileState> {
  const { user, school, sdb } = await office();
  const values = { ...strings(formData, JOB), mpo: formData.get("mpo") === "on" ? "on" : "" };
  const p = JobInput.safeParse(fields(formData, JOB, ["mpo"]));
  if (!p.success) return { errors: issues(p.error), values, at: now() };
  return done(staffId, await saveJob(sdb, school.id, staffId, p.data, user.id), values);
}

export async function saveBankAction(staffId: number, _prev: ProfileState, formData: FormData): Promise<ProfileState> {
  const { user, school, sdb } = await office();
  const values = strings(formData, BANK);
  const p = BankInput.safeParse({ ...strings(formData, [...BANK, "bankAccountNo"]), clearAccount: formData.get("clearAccount") === "on" });
  if (!p.success) return { errors: issues(p.error), values, at: now() };
  const r = await saveBank(sdb, school.id, staffId, p.data, user.id);
  // T11.5: a new (or removed) account number → the staff member and every admin, at once
  if (r.ok && r.accountChanged) await tryAutoSms(() => bankChangedSms(sdb, school, staffId, String(now())));
  return done(staffId, r, values);
}

/** Shows the whole account number once, to the office (logged). */
export async function revealBankAction(staffId: number): Promise<ProfileState> {
  const { user, school, sdb } = await office();
  const account = await revealBankAccount(sdb, school.id, staffId, user.id);
  return account ? { account, at: now() } : { errors: { form: "notFound" }, at: now() };
}

/** Add (rowId 0) or change a row. Bound: saveRowAction.bind(null, staffId, kind, rowId). */
export async function saveRowAction(staffId: number, kind: RowKind, rowId: number, _prev: ProfileState, formData: FormData): Promise<ProfileState> {
  const { user, school, sdb } = await office();
  if (!(kind in ROW)) return { errors: { form: "notFound" }, at: now() };
  const values = strings(formData, ROW[kind]);
  const p = SCHEMA[kind].safeParse(values);
  if (!p.success) return { errors: issues(p.error), values, at: now() };
  const r = await saveRow(sdb, school.id, staffId, kind, rowId || null, p.data as never, user.id);
  const state = done(staffId, r, values);
  // an added row: the form starts empty again
  return r.ok && !rowId ? { ...state, values: {} } : state;
}

export async function removeRowAction(staffId: number, kind: RowKind, rowId: number): Promise<ProfileState> {
  const { user, school, sdb } = await office();
  if (!(kind in ROW)) return { errors: { form: "notFound" }, at: now() };
  return done(staffId, await removeRow(sdb, school.id, staffId, kind, rowId, user.id), {});
}

/** T11.3: remove one of a staff member's papers (the file goes too). */
export async function removeStaffDocumentAction(staffId: number, docId: number): Promise<ProfileState> {
  const { user, school, sdb } = await office();
  const r = await removeStaffDocument(sdb, school.id, staffId, docId, user.id);
  if (!r.ok) return { errors: { form: "notFound" }, at: now() };
  revalidatePath(`/admin/staff/${staffId}`, "layout");
  return { saved: "saved", at: now() };
}
