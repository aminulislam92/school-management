// One address as a form sends it: picked from the country's list down to the union
// (src/lib/geo/areas.ts), then the village / road and the post office written by hand. Used by
// the parents' online application and the office's admission / edit form. Whether the union is
// one of that upazila's is checked on the server (src/server/geo/local.ts), which has the list.
import { z } from "zod";
import { toEnglishDigits } from "@/lib/bangla";
import { areasOf, checkChain } from "./areas";

const areaId = (message: string) => z.string().transform((s) => toEnglishDigits(s).trim()).refine((s) => /^\d{1,5}$/.test(s), { message }).transform(Number);
const words = (min: number, max: number, message: string) => z.string().transform((s) => s.trim().replace(/\s+/g, " ")).pipe(z.string().min(min, { message }).max(max, { message }));
export const PlaceInput = z
  .object({
    division: areaId("division"),
    district: areaId("district"),
    upazila: areaId("upazila"),
    union: areaId("union"),
    village: words(2, 120, "village"),
    postOffice: words(2, 60, "postOffice"),
    postCode: z.string().transform((s) => toEnglishDigits(s).replace(/\s/g, "")).refine((s) => s === "" || /^\d{4}$/.test(s), { message: "postCode" }).transform((s) => s || null),
  })
  .superRefine((p, ctx) => {
    const a = areasOf(p);
    if (a.district && a.district.parentId !== p.division) ctx.addIssue({ code: "custom", message: "district", path: ["district"] });
    else if (a.upazila && a.upazila.parentId !== p.district) ctx.addIssue({ code: "custom", message: "upazila", path: ["upazila"] });
    else if (!checkChain(p)) ctx.addIssue({ code: "custom", message: "upazila", path: ["upazila"] });
  });
export type PlaceInput = z.infer<typeof PlaceInput>;
export const PLACE_PARTS = ["division", "district", "upazila", "union", "village", "postOffice", "postCode"] as const;

/** A form's place fields (`<prefix>division`, …) → the parts; null when every box is empty (no address picked). */
export function placeFromForm(get: (k: string) => string, prefix: string): Record<string, string> | null {
  const raw = Object.fromEntries(PLACE_PARTS.map((k) => [k, get(`${prefix}${k}`)]));
  return Object.values(raw).every((v) => !v.trim()) ? null : raw;
}
