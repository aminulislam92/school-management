// The certificate register's rules (T13.1), with no database, so forms may import them.
import type { CertificateKind } from "@prisma/client";

export const CERTIFICATE_KINDS = ["TC", "TESTIMONIAL", "STUDYING", "CHARACTER", "STAFF_EXPERIENCE", "STAFF_SERVICE"] as const satisfies readonly CertificateKind[];
/** For students or for staff. */
export const STAFF_KINDS: readonly CertificateKind[] = ["STAFF_EXPERIENCE", "STAFF_SERVICE"];

/** The number's first part, per kind (the school may change it later, T13.7). */
export const CERTIFICATE_PREFIX: Record<CertificateKind, string> = {
  TC: "TC", TESTIMONIAL: "TM", STUDYING: "SC", CHARACTER: "CC", STAFF_EXPERIENCE: "EXP", STAFF_SERVICE: "SRV",
};

/** "TC", 2026, 12 → "TC/2026/0012"; past 9999 it simply grows. */
export const formatCertificateNumber = (prefix: string, year: number, serial: number) => `${prefix}/${year}/${String(serial).padStart(4, "0")}`;

/** The running number's counter: one per kind and year ("certtc:2026", "certstaffexperience:2026"). */
export const certificateCounterKey = (kind: CertificateKind, year: number) => `cert${kind.toLowerCase().replace(/_/g, "")}:${year}`;

/**
 * A reason to cancel: at least 3 letters, at most 300 characters. Letters, not characters: a
 * Bangla vowel sign is a character of its own ("ভুল" is 3 characters but 2 letters).
 */
export function cancelReason(raw: string): string | null {
  const s = raw.replace(/\s+/g, " ").trim();
  const letters = [...s].filter((ch) => /[\p{L}\p{N}]/u.test(ch)).length;
  return letters >= 3 && s.length <= 300 ? s : null;
}

/** The register's filters from the address bar. */
export function parseRegisterParams(sp: Record<string, string | string[] | undefined>) {
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
  const kind = (CERTIFICATE_KINDS as readonly string[]).includes(one(sp.kind)) ? (one(sp.kind) as CertificateKind) : null;
  const year = /^\d{4}$/.test(one(sp.year)) ? Number(one(sp.year)) : null;
  const status = one(sp.status) === "CANCELLED" ? ("CANCELLED" as const) : one(sp.status) === "ISSUED" ? ("ISSUED" as const) : null;
  const page = Math.max(1, Math.min(1000, Number(one(sp.page)) || 1));
  return { kind, year, status, q: one(sp.q).trim().slice(0, 60), page };
}
export type RegisterFilter = ReturnType<typeof parseRegisterParams>;
