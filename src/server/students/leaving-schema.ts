// The TC (transfer certificate / ছাড়পত্র) form. No database here, so the form may import it.
import { z } from "zod";
import { isYmd } from "@/lib/dates";

/** Common reasons, offered as one-click choices; any text is fine. */
export const TC_REASONS = ["transfer", "moved", "financial", "health", "marriage"] as const;

/** How the student left (T5.8a): a TC to another school, stopped studying (dropout: no TC certificate), or something else. */
export const LEAVE_KINDS = ["TC", "DROPOUT", "OTHER"] as const;
export type LeaveKindValue = (typeof LEAVE_KINDS)[number];

export const TcInput = z.object({
  kind: z.enum(LEAVE_KINDS, { message: "kind" }).default("TC"),
  leftOn: z.string().trim().refine(isYmd, { message: "leftOn" }),
  reason: z.string().trim().min(2, { message: "reason" }).max(200, { message: "reason" }),
  // T13.3: what the transfer certificate says of their conduct ("ভালো", "সন্তোষজনক" …); empty = the default
  conduct: z.string().default("").transform((s) => s.replace(/\s+/g, " ").trim()).pipe(z.string().max(60, { message: "conduct" })),
});
export type TcInput = z.infer<typeof TcInput>;

export const tcFormValues = (f: FormData) => ({ kind: String(f.get("kind") ?? "TC"), leftOn: String(f.get("leftOn") ?? ""), reason: String(f.get("reason") ?? ""), conduct: String(f.get("conduct") ?? "") });

/** Offered in the conduct box (any text is allowed). */
export const CONDUCTS = ["ভালো", "সন্তোষজনক", "অত্যন্ত ভালো"] as const;

/** zod issues → { leftOn: "leftOn" } */
export function tcErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) out[String(issue.path[0] ?? "form")] ??= issue.message;
  return out;
}
