// SMS to a circular's applicants by where they stand (T10.6). No database here: the browser form
// imports it too.
//   groups     fee still owed · accepted (waiting for the result) · given an admission-test roll ·
//              chosen, not yet admitted · on the waiting list · not chosen · admitted · everyone
//              (but the rejected)
//   variables  {name} {app_no} {class} {school_name} {date} for all; {amount} for the fee owed;
//              {exam_date} {exam_place} {roll} for the test; {last_day} for the chosen; {place}
//              for the waiting list. One the group doesn't have is refused before anything is sent.
import { toEnglishDigits } from "@/lib/bangla";
import { BODY_MAX } from "@/server/sms/bulk-schema";

export const APPLICANT_GROUPS = ["FEE_DUE", "ACCEPTED", "EXAM", "SELECTED", "WAITING", "NOT_SELECTED", "ADMITTED", "ALL"] as const;
export type ApplicantGroup = (typeof APPLICANT_GROUPS)[number];

const BASE = ["name", "app_no", "class", "school_name", "date"] as const;
export const APPLICANT_VARS: Record<ApplicantGroup, readonly string[]> = {
  FEE_DUE: [...BASE, "amount"],
  ACCEPTED: BASE,
  EXAM: [...BASE, "exam_date", "exam_place", "roll"],
  SELECTED: [...BASE, "last_day"],
  WAITING: [...BASE, "place"],
  NOT_SELECTED: BASE,
  ADMITTED: BASE,
  ALL: BASE,
};

export type ApplicantSmsInput = { group: ApplicantGroup; seatId: number | null; body: string };

export function unknownApplicantVars(body: string, group: ApplicantGroup): string[] {
  const used = [...body.matchAll(/\{([a-z_]+)\}/g)].map((m) => m[1]);
  return [...new Set(used.filter((v) => !APPLICANT_VARS[group].includes(v)))];
}

export function parseApplicantSmsForm(f: FormData): { ok: true; data: ApplicantSmsInput } | { ok: false; errors: Record<string, string> } {
  const group = String(f.get("group") ?? "") as ApplicantGroup;
  const body = String(f.get("body") ?? "").replace(/\r\n/g, "\n").trim();
  const raw = toEnglishDigits(String(f.get("seatId") ?? "")).trim();
  const seatId = /^\d{1,9}$/.test(raw) && Number(raw) > 0 ? Number(raw) : null;
  const errors: Record<string, string> = {};
  if (!APPLICANT_GROUPS.includes(group)) errors.group = "group";
  if (!body) errors.body = "required";
  else if ([...body].length > BODY_MAX) errors.body = "long";
  else if (!errors.group) {
    const bad = unknownApplicantVars(body, group);
    if (bad.length) errors.body = `vars:${bad.map((v) => `{${v}}`).join(", ")}`;
  }
  return Object.keys(errors).length ? { ok: false, errors } : { ok: true, data: { group, seatId, body } };
}
