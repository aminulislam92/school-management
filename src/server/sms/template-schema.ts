// The school's own SMS texts (T5.10, /admin/sms/templates). No database here, so the form
// imports it too. Each kind has its own variables; any other {word} is refused, so a typo
// never reaches a guardian as "{studnt_name}". The OTP text is not here: it is the same for
// every school (security), and only the platform sets it.
import { VARS_BY_GROUP } from "./bulk-schema";

export const TEMPLATE_KEYS = ["ABSENT", "ABSENT_STREAK", "RECEIPT", "RESULT", "DUE_REMINDER"] as const;
export type TemplateKey = (typeof TEMPLATE_KEYS)[number];

export const TEMPLATE_VARS: Record<TemplateKey, readonly string[]> = {
  ABSENT: ["student_name", "class", "date", "school_name"],
  ABSENT_STREAK: ["student_name", "class", "days", "date", "school_name"],
  RECEIPT: ["student_name", "class", "amount", "receipt_no", "date", "school_name"],
  RESULT: ["exam_name", "student_name", "class", "gpa", "position", "school_name"],
  DUE_REMINDER: VARS_BY_GROUP.DUES, // sent from the bulk page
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
