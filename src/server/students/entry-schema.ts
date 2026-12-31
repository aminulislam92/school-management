// T28 "তথ্য সংগ্রহ": what a family types about a child who already studies here, with no database,
// so the form (browser), the server and the tests share the rules. Asked: what the school's
// register needs; left to later: the photo, birth registration, NID, work and blood group.
// The boxes are kept as typed (`values`), and read into the same AdmissionInput the office's own
// admission form makes, so an approved entry is admitted by exactly the same rules.
import type { Level } from "@prisma/client";
import { toEnglishDigits } from "@/lib/bangla";
import { isYmd, toDhakaYmd } from "@/lib/dates";
import { PLACE_PARTS } from "@/lib/geo/place-schema";
import { AdmissionInput, ageOn } from "./admission-schema";

/** Entries from one internet address to one school in an hour: a whole class may sit on the school's own Wi-Fi. */
export const ENTRY_PER_IP_HOUR = 300;
/** Entries one form holds, approved ones included (a class with all its sections is far smaller). */
export const ENTRY_PER_FORM = 2000;
/** Approved in one go: each student is made in its own transaction. */
export const APPROVE_MAX = 50;
export const NOTE_MAX = 300;

export const ENTRY_KEYS = [
  "sectionId", "roll", "groupId", "electiveSubjectIds", "optionalSubjectId",
  "nameBn", "nameEn", "dateOfBirth", "gender", "religion",
  "fatherName", "motherName", "fatherNameEn", "motherNameEn", "fatherDead", "motherDead",
  "guardianRelation", "guardianName", "guardianLabel", "phone",
  ...PLACE_PARTS.map((k) => `present.${k}` as const), "sameAddress", ...PLACE_PARTS.map((k) => `permanent.${k}` as const),
  "birthRegNo", "bloodGroup", "fatherNid", "fatherOccupation", "motherNid", "motherOccupation",
] as const;
export type EntryKey = (typeof ENTRY_KEYS)[number];
export type EntryValues = Record<EntryKey, string>;

/** The boxes that may stay empty, together at the end of the form. */
export const OPTIONAL_KEYS: readonly EntryKey[] = ["birthRegNo", "bloodGroup", "fatherNid", "fatherOccupation", "motherNid", "motherOccupation"];

/**
 * What a class's form asks on top of the rest: the group (9-12), and the parents' English names —
 * every class since T28.10 (the school's decision: ready for the board's registration in class 9).
 */
export type EntryNeeds = { group: boolean; parentsEn: boolean };
export const entryNeeds = (c: { level: Level; hasGroups: boolean }): EntryNeeds => ({ group: c.hasGroups, parentsEn: true });
/**
 * Approving: an entry sent before T28.10 from a class below 9 was never asked the English names, so
 * approval asks them only where the board needs them (9-12); sending and correcting ask everywhere.
 */
export const approvalNeeds = (c: { level: Level; hasGroups: boolean }): EntryNeeds => ({ group: c.hasGroups, parentsEn: c.hasGroups || c.level === "HIGHER_SECONDARY" });

const cut = (s: string) => s.slice(0, 300); // no box takes more; a row can't be stuffed

export const entryValues = (f: FormData) => Object.fromEntries(ENTRY_KEYS.map((k) => [k, cut(String(f.get(k) ?? ""))])) as EntryValues;
/** The saved `values` column, whatever it holds. */
export const readValues = (v: unknown): EntryValues => {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  return Object.fromEntries(ENTRY_KEYS.map((k) => [k, typeof o[k] === "string" ? (o[k] as string) : ""])) as EntryValues;
};

/** Where an AdmissionInput error belongs on this form. */
function keyOf(path: string, relation: string): string {
  if (path === "guardians" || path.startsWith("guardians.")) {
    const field = path.split(".")[2];
    const side = relation === "FATHER" ? "father" : relation === "MOTHER" ? "mother" : "guardian";
    if (field === "name") return `${side}Name`;
    if (field === "nid") return `${side}Nid`;
    if (field === "occupation") return `${side}Occupation`;
    return field === "phone" ? "phone" : "guardianRelation";
  }
  return path.replace(/^(student|enrollment)\./, "");
}

/** Errors as the admission rules name them ("student.nameBn", "enrollment.roll") → this form's boxes. */
export const entryErrors = (errors: Record<string, string>, relation: string) =>
  Object.fromEntries(Object.entries(errors).map(([k, code]) => [keyOf(k, relation), code]));

/**
 * The boxes as typed → the admission input, or errors by box name.
 * `admissionDate`: the family isn't asked; the session's first day, like a list upload.
 */
export function parseEntry(v: EntryValues, o: { sessionId: number; admissionDate: string; needs: EntryNeeds; now: Date }): { ok: true; data: AdmissionInput } | { ok: false; errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  const rel = v.guardianRelation;
  const same = v.sameAddress === "on";
  const place = (side: "present" | "permanent") => Object.fromEntries(PLACE_PARTS.map((k) => [k, v[`${side}.${k}`]]));
  const [name, nid, occupation] = rel === "FATHER" ? [v.fatherName, v.fatherNid, v.fatherOccupation] : rel === "MOTHER" ? [v.motherName, v.motherNid, v.motherOccupation] : [v.guardianName, "", ""];
  const r = AdmissionInput.safeParse({
    student: {
      nameBn: v.nameBn, nameEn: v.nameEn, dateOfBirth: v.dateOfBirth, gender: v.gender, religion: v.religion, bloodGroup: v.bloodGroup, birthRegNo: v.birthRegNo,
      presentAddress: "", permanentAddress: "", sameAddress: same, present: place("present"), permanent: same ? null : place("permanent"),
      previousSchool: "", admissionDate: o.admissionDate,
      fatherName: v.fatherName, motherName: v.motherName, fatherNameEn: v.fatherNameEn, motherNameEn: v.motherNameEn,
      fatherNid: v.fatherNid, motherNid: v.motherNid, fatherOccupation: v.fatherOccupation, motherOccupation: v.motherOccupation,
      fatherDead: v.fatherDead === "on", motherDead: v.motherDead === "on",
    },
    guardians: [{ relation: rel, relationLabel: v.guardianLabel, name, phone: v.phone, nid, occupation, isPrimary: true }],
    enrollment: {
      sessionId: o.sessionId, sectionId: v.sectionId, roll: v.roll, groupId: o.needs.group ? v.groupId : "",
      electiveSubjectIds: v.electiveSubjectIds.split(",").map((x) => x.trim()).filter(Boolean), optionalSubjectId: v.optionalSubjectId,
    },
  });
  if (!r.success) for (const i of r.error.issues) errors[keyOf(i.path.join("."), rel)] ??= i.message;

  // asked here, though the office's own form lets them be empty
  const need = (k: EntryKey, code: string) => { if ([...v[k].trim()].length < 2) errors[k] = code; };
  need("fatherName", "personName");
  need("motherName", "personName");
  if (o.needs.parentsEn) {
    need("fatherNameEn", "nameEn");
    need("motherNameEn", "nameEn");
  }
  if (o.needs.group && !v.groupId) errors.groupId = "groupId";
  if (rel === "OTHER") {
    need("guardianName", "personName");
    need("guardianLabel", "guardianLabel");
  }
  if ((rel === "FATHER" && v.fatherDead === "on") || (rel === "MOTHER" && v.motherDead === "on")) errors.guardianRelation = "deadGuardian";
  const dob = v.dateOfBirth.trim();
  if (!errors.dateOfBirth && isYmd(dob)) {
    const age = ageOn(dob, toDhakaYmd(o.now));
    if (age < 2 || age >= 25) errors.dateOfBirth = "age";
  }
  return Object.keys(errors).length || !r.success ? { ok: false, errors } : { ok: true, data: r.data };
}

/** May families send now? Switched on, and the last day (a Dhaka date) not over. */
export const formOpen = (f: { isOpen: boolean; closesOn: Date | null }, now: Date) => f.isOpen && (!f.closesOn || toDhakaYmd(now) <= f.closesOn.toISOString().slice(0, 10));

/** "১০২৪" or " 1024" → 1024; anything else → null. */
export function parseEntryNo(v: string): number | null {
  const s = toEnglishDigits(v).trim();
  return /^\d{1,9}$/.test(s) ? Number(s) : null;
}

/** The rolls (per section) that more than one waiting entry gives: "12:7". */
export function doubleRolls(rows: readonly { sectionId: number; roll: number }[]): Set<string> {
  const seen = new Set<string>();
  const twice = new Set<string>();
  for (const r of rows) {
    const k = `${r.sectionId}:${r.roll}`;
    if (seen.has(k)) twice.add(k);
    seen.add(k);
  }
  return twice;
}
