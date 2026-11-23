// How long a code by SMS/email stays valid (T14.7): the super admin sets it on /super/settings,
// within these limits — too long and a guessed code has longer to work, too short and an SMS
// that comes late is already dead. No database here: the form and the tests import it.
export const CODE_MINUTES = {
  otp: { min: 2, max: 30, default: 5 }, // a guardian's login code
  reset: { min: 5, max: 60, default: 10 }, // a password reset code
} as const;
export type CodeKind = keyof typeof CODE_MINUTES;
export type CodeMinutes = Record<CodeKind, number>;

const toDigits = (s: string) => s.trim().replace(/[০-৯]/g, (d) => String("০১২৩৪৫৬৭৮৯".indexOf(d)));

/** A stored value as it is used: outside the limits (or missing) → the default. */
export function minutesFor(kind: CodeKind, stored: unknown): number {
  const r = CODE_MINUTES[kind];
  return typeof stored === "number" && Number.isInteger(stored) && stored >= r.min && stored <= r.max ? stored : r.default;
}

/** The settings form: whole minutes within the limits (Bangla digits too). */
export function parseCodeMinutes(get: (name: CodeKind) => string | null): { ok: true; value: CodeMinutes } | { ok: false; error: CodeKind } {
  const value = {} as CodeMinutes;
  for (const kind of Object.keys(CODE_MINUTES) as CodeKind[]) {
    const raw = toDigits(get(kind) ?? "");
    const n = /^\d{1,3}$/.test(raw) ? Number(raw) : NaN;
    if (!(n >= CODE_MINUTES[kind].min && n <= CODE_MINUTES[kind].max)) return { ok: false, error: kind };
    value[kind] = n;
  }
  return { ok: true, value };
}
