// The studying certificate (প্রত্যয়নপত্র) and the character certificate (চারিত্রিক সনদ), T13.5:
// everything about the student is in the system; the office only picks the kind, may say what
// it is for (a bank account, a stipend …) and, for the character certificate, the conduct.
// No database, so the form may import it.
import { z } from "zod";

export const ATTESTATION_KINDS = ["STUDYING", "CHARACTER"] as const;
export type AttestationKind = (typeof ATTESTATION_KINDS)[number];

/** Offered in the purpose box (any text is allowed). */
export const PURPOSES = ["ব্যাংক হিসাব খোলা", "উপবৃত্তি", "পাসপোর্ট", "জন্ম নিবন্ধন", "বৃত্তি পরীক্ষা", "ভিসা"] as const;

const tidy = (max: number, message: string) => z.string().default("").transform((s) => s.replace(/\s+/g, " ").trim()).pipe(z.string().max(max, { message }));

export const AttestationInput = z.object({
  kind: z.enum(ATTESTATION_KINDS, { message: "kind" }),
  purpose: tidy(100, "purpose"),
  conduct: tidy(60, "conduct"),
});
export type AttestationInput = z.infer<typeof AttestationInput>;

export const attestationValues = (f: FormData) => ({ kind: String(f.get("kind") ?? ""), purpose: String(f.get("purpose") ?? ""), conduct: String(f.get("conduct") ?? "") });
