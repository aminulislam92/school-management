// Help requests (T6.16), no database here: the forms and the tests import it.
export const HELP_CATEGORIES = ["LOGIN", "FEES", "RESULTS", "SMS", "ADMISSION", "OTHER"] as const;
export type HelpCategory = (typeof HELP_CATEGORIES)[number];
export const HELP_STATUSES = ["OPEN", "IN_PROGRESS", "RESOLVED", "CLOSED"] as const;
export type HelpStatus = (typeof HELP_STATUSES)[number];
export const SUBJECT_MAX = 150;
export const BODY_MAX = 5000;
export const REPLY_MAX = 5000;

export type HelpInput = { category: HelpCategory; subject: string; body: string; contactPhone: string };
export type HelpField = "category" | "subject" | "body" | "contactPhone";

const clean = (s: string) => s.replace(/\r\n/g, "\n").trim();

export function parseHelpForm(get: (k: HelpField) => string | null): { ok: true; value: HelpInput } | { ok: false; error: HelpField } {
  const category = (get("category") ?? "") as HelpCategory;
  if (!HELP_CATEGORIES.includes(category)) return { ok: false, error: "category" };
  const subject = clean(get("subject") ?? "").replace(/\s+/g, " ");
  if (subject.length < 3 || subject.length > SUBJECT_MAX) return { ok: false, error: "subject" };
  const body = clean(get("body") ?? "");
  if (body.length < 10 || body.length > BODY_MAX) return { ok: false, error: "body" };
  const contactPhone = clean(get("contactPhone") ?? "");
  if (contactPhone.length > 20) return { ok: false, error: "contactPhone" };
  return { ok: true, value: { category, subject, body, contactPhone } };
}

export function parseReply(raw: string | null): string | null {
  const body = clean(raw ?? "");
  return body.length >= 1 && body.length <= REPLY_MAX ? body : null;
}

export const parseStatus = (raw: string | null): HelpStatus | null => (HELP_STATUSES.includes(raw as HelpStatus) ? (raw as HelpStatus) : null);

/** "HR-2026-0007" — numbered per school and year. */
export const helpNumber = (year: number, n: number) => `HR-${year}-${String(n).padStart(4, "0")}`;

