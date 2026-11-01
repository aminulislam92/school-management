// The TC (transfer certificate / ছাড়পত্র) form. No database here, so the form may import it.
import { z } from "zod";
import { isYmd } from "@/lib/dates";

/** Common reasons, offered as one-click choices; any text is fine. */
export const TC_REASONS = ["transfer", "moved", "financial", "health", "marriage"] as const;

export const TcInput = z.object({
  leftOn: z.string().trim().refine(isYmd, { message: "leftOn" }),
  reason: z.string().trim().min(2, { message: "reason" }).max(200, { message: "reason" }),
});
export type TcInput = z.infer<typeof TcInput>;

export const tcFormValues = (f: FormData) => ({ leftOn: String(f.get("leftOn") ?? ""), reason: String(f.get("reason") ?? "") });

/** zod issues → { leftOn: "leftOn" } */
export function tcErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) out[String(issue.path[0] ?? "form")] ??= issue.message;
  return out;
}
