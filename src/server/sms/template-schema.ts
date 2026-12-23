// The school's own SMS texts (T5.10, /admin/sms/templates). No database here, so the form
// imports it too. Each kind has its own variables; any other {word} is refused, so a typo
// never reaches a guardian as "{studnt_name}". The OTP text is not here: it is the same for
// every school (security), and only the platform sets it.
import { VARS_BY_GROUP } from "./bulk-schema";

export const TEMPLATE_KEYS = ["ABSENT", "ABSENT_STREAK", "RECEIPT", "RESULT", "DUE_REMINDER", "MARKS_REQUEST", "MARKS_APPROVED", "MARKS_DECLINED", "LEAVE_REQUEST", "LEAVE_APPROVED", "LEAVE_DECLINED", "STUDENT_LEAVE_REQUEST", "STUDENT_LEAVE_APPROVED", "STUDENT_LEAVE_DECLINED", "PROFILE_REQUEST", "PROFILE_APPROVED", "PROFILE_DECLINED", "BANK_CHANGED", "ARRIVED", "DEPARTED"] as const;
export type TemplateKey = (typeof TEMPLATE_KEYS)[number];

export const TEMPLATE_VARS: Record<TemplateKey, readonly string[]> = {
  ABSENT: ["student_name", "class", "date", "school_name"],
  ABSENT_STREAK: ["student_name", "class", "days", "date", "school_name"],
  RECEIPT: ["student_name", "class", "amount", "receipt_no", "date", "school_name"],
  // result_link: the website's result search ("abc.edu.example.com/results"), empty while it is off or this result is kept off it
  RESULT: ["exam_name", "student_name", "class", "gpa", "position", "school_name", "result_link"],
  DUE_REMINDER: VARS_BY_GROUP.DUES, // sent from the bulk page
  // to staff (T4.19): a teacher's request after the marks deadline → the admins; the answer → the teacher
  MARKS_REQUEST: ["teacher_name", "exam_name", "sheet", "school_name"],
  MARKS_APPROVED: ["teacher_name", "exam_name", "sheet", "until", "school_name"],
  MARKS_DECLINED: ["teacher_name", "exam_name", "sheet", "note", "school_name"],
  // staff leave (T8): an application → the admins; the answer → the staff member
  LEAVE_REQUEST: ["staff_name", "leave_type", "from", "to", "leave_days", "school_name"],
  LEAVE_APPROVED: ["staff_name", "leave_type", "from", "to", "leave_days", "school_name"],
  LEAVE_DECLINED: ["staff_name", "leave_type", "from", "to", "note", "school_name"],
  // student leave (T8.6): a guardian's application → the class teacher; the answer → the guardian
  STUDENT_LEAVE_REQUEST: ["student_name", "class", "from", "to", "leave_days", "school_name"],
  STUDENT_LEAVE_APPROVED: ["student_name", "class", "from", "to", "leave_days", "school_name"],
  STUDENT_LEAVE_DECLINED: ["student_name", "class", "from", "to", "note", "school_name"],
  // staff profile (T11.5): a change request → the admins; the answer → the staff member; a changed
  // salary account → the staff member and the admins
  PROFILE_REQUEST: ["staff_name", "change", "school_name"],
  PROFILE_APPROVED: ["staff_name", "change", "school_name"],
  PROFILE_DECLINED: ["staff_name", "change", "note", "school_name"],
  BANK_CHANGED: ["staff_name", "account", "school_name"],
  // time attendance (T23.6): the child punched in / out on the school's machine
  ARRIVED: ["student_name", "class", "time", "date", "school_name"],
  DEPARTED: ["student_name", "class", "time", "date", "school_name"],
};

export const TEMPLATE_MAX = 400; // characters (a Bangla SMS of ~6 parts)

export function templateErrors(body: string, key: TemplateKey): string | null {
  const b = body.trim();
  if (!b) return "required";
  if ([...b].length > TEMPLATE_MAX) return "long";
  if (/\{(?![a-z_]+\})|(?<!\{[a-z_]*)\}/.test(b)) return "braces";
  const bad = [...new Set([...b.matchAll(/\{([a-z_]+)\}/g)].map((m) => m[1]).filter((v) => !TEMPLATE_VARS[key].includes(v)))];
  return bad.length ? `vars:${bad.map((v) => `{${v}}`).join(", ")}` : null;
}

export function parseTemplateForm(f: FormData): { ok: true; data: { key: TemplateKey; bodyBn: string; bodyEn: string } } | { ok: false; errors: Record<string, string> } {
  const key = String(f.get("key") ?? "") as TemplateKey;
  if (!TEMPLATE_KEYS.includes(key)) return { ok: false, errors: { form: "key" } };
  const bodyBn = String(f.get("bodyBn") ?? "").replace(/\r\n/g, "\n").trim();
  const bodyEn = String(f.get("bodyEn") ?? "").replace(/\r\n/g, "\n").trim();
  const errors: Record<string, string> = {};
  const eb = templateErrors(bodyBn, key);
  const ee = templateErrors(bodyEn, key);
  if (eb) errors.bodyBn = eb;
  if (ee) errors.bodyEn = ee;
  return Object.keys(errors).length ? { ok: false, errors } : { ok: true, data: { key, bodyBn, bodyEn } };
}
