// Rules for the fee-type form (US-6.1). No database access, so the browser form can import it.
import type { FeeFrequency } from "@prisma/client";
import { z } from "zod";

export const FEE_FREQUENCIES = ["ONE_TIME", "MONTHLY", "EXAM"] as const satisfies readonly FeeFrequency[];

const name = z.string().trim().min(1, { message: "name" }).max(50, { message: "name" });

export const FeeTypeInput = z.object({
  nameBn: name,
  nameEn: name,
  frequency: z.enum(FEE_FREQUENCIES, { message: "frequency" }),
});
export type FeeTypeInput = z.infer<typeof FeeTypeInput>;

export const FEE_TYPE_FIELDS = ["nameBn", "nameEn", "frequency"] as const;

export function parseFeeTypeForm(formData: FormData) {
  return FeeTypeInput.safeParse(Object.fromEntries(FEE_TYPE_FIELDS.map((k) => [k, String(formData.get(k) ?? "")])));
}
