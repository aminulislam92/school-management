// Guardian forms and list filters. No database here, so client forms may import it.
import { z } from "zod";
import { toEnglishDigits } from "@/lib/bangla";
import { GuardianInput } from "@/server/students/admission-schema";

/** Editing a guardian (the same person for every child). */
export const GuardianEditInput = GuardianInput.pick({ name: true, phone: true, nid: true, occupation: true });
export type GuardianEditInput = z.infer<typeof GuardianEditInput>;

/** Adding a guardian to a student: someone already in the school (same phone), or a new person. */
export const LinkGuardianInput = GuardianInput.pick({ relation: true, relationLabel: true, name: true, phone: true, nid: true, occupation: true });
export type LinkGuardianInput = z.infer<typeof LinkGuardianInput>;

export const GUARDIAN_FIELDS = ["name", "phone", "nid", "occupation"] as const;

export const guardianFormValues = (f: FormData) => Object.fromEntries([...GUARDIAN_FIELDS, "relation", "relationLabel"].map((k) => [k, String(f.get(k) ?? "")]));

/** zod issues → { phone: "phone", name: "guardianName" } */
export function guardianErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) out[String(issue.path[0] ?? "form")] ??= issue.message;
  return out;
}

export const GUARDIAN_PAGE_SIZE = 25;

export type GuardianListQuery = { q: string; page: number };

export function parseGuardianListParams(params: Record<string, string | string[] | undefined>): GuardianListQuery {
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
  const page = Number(toEnglishDigits(one(params.page)));
  return {
    q: one(params.q).trim().replace(/\s+/g, " ").slice(0, 60),
    page: Number.isInteger(page) && page >= 1 && page <= 10_000 ? page : 1,
  };
}
