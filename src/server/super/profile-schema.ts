// The super admin's own profile form (T6.14), no database here: the form and the tests import it.
export const DISPLAY_NAME_MAX = 80;
export const EMAIL_CODE_MAX_ATTEMPTS = 5;
export const EMAIL_CODE_MAX_PER_HOUR = 3;

const EMAIL = /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/;
export const cleanEmail = (raw: string) => raw.trim().toLowerCase();
export const isEmail = (s: string) => EMAIL.test(s) && s.length <= 255;

/** A name: trimmed, single spaces, no tags or line breaks. */
export function cleanDisplayName(raw: string): { ok: true; value: string | null } | { ok: false } {
  const v = raw.replace(/\s+/g, " ").trim();
  if (v.length > DISPLAY_NAME_MAX || /[<>]/.test(v)) return { ok: false };
  return { ok: true, value: v || null };
}
