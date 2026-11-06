// The bulk-SMS form (T5.9, US-8.2 / 6.8). No database here, so the browser form imports it too.
//   groups     whole school, a class, a section (guardians of studying students), those who owe
//              fees (their guardians, with the amount), or the staff
//   variables  {student_name} {class} {roll} {school_name} {date} for guardians;
//              {amount} {months} only for those who owe; {name} {school_name} {date} for staff
// A variable the group doesn't have is refused before anything is sent.
import { toEnglishDigits } from "@/lib/bangla";

export const BULK_GROUPS = ["ALL", "CLASS", "SECTION", "DUES", "STAFF"] as const;
export type BulkGroup = (typeof BULK_GROUPS)[number];

const STUDENT_VARS = ["student_name", "class", "roll", "school_name", "date"] as const;
export const VARS_BY_GROUP: Record<BulkGroup, readonly string[]> = {
  ALL: STUDENT_VARS,
  CLASS: STUDENT_VARS,
  SECTION: STUDENT_VARS,
  DUES: [...STUDENT_VARS, "amount", "months"],
  STAFF: ["name", "school_name", "date"],
};

export const BODY_MAX = 600; // characters; a Bangla SMS of ~9 parts

/** Variables used in `body` that `group` doesn't have. */
export function unknownVars(body: string, group: BulkGroup): string[] {
  const used = [...body.matchAll(/\{([a-z_]+)\}/g)].map((m) => m[1]);
  return [...new Set(used.filter((v) => !VARS_BY_GROUP[group].includes(v)))];
}

export type BulkInput = { group: BulkGroup; classId: number | null; sectionId: number | null; body: string; withLeft: boolean };

const id = (v: FormDataEntryValue | null) => {
  const s = toEnglishDigits(String(v ?? "")).trim();
  return /^\d{1,9}$/.test(s) && Number(s) > 0 ? Number(s) : null;
};

export function parseBulkForm(f: FormData): { ok: true; data: BulkInput } | { ok: false; errors: Record<string, string> } {
  const group = String(f.get("group") ?? "") as BulkGroup;
  const body = String(f.get("body") ?? "").replace(/\r\n/g, "\n").trim();
  const errors: Record<string, string> = {};
  if (!BULK_GROUPS.includes(group)) errors.group = "group";
  const classId = id(f.get("classId"));
  const sectionId = id(f.get("sectionId"));
  if (group === "CLASS" && !classId) errors.classId = "classId";
  if (group === "SECTION" && !sectionId) errors.sectionId = "sectionId";
  if (!body) errors.body = "required";
  else if ([...body].length > BODY_MAX) errors.body = "long";
  else if (!errors.group) {
    const bad = unknownVars(body, group);
    if (bad.length) errors.body = `vars:${bad.map((v) => `{${v}}`).join(", ")}`;
  }
  if (Object.keys(errors).length) return { ok: false, errors };
  return {
    ok: true,
    data: { group, classId: group === "CLASS" || group === "DUES" ? classId : null, sectionId: group === "SECTION" ? sectionId : null, body, withLeft: group === "DUES" && f.get("withLeft") === "on" },
  };
}
