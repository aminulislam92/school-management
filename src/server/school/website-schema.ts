// The public home page's settings form (T6.8). No database: the form and the server share it.
import { z } from "zod";
import { SITE_THEME_KEYS } from "@/lib/site-themes";

const text = (max: number) => z.string().trim().max(max, { message: "tooLong" }).transform((s) => s || null);

export const WebsiteInput = z.object({
  theme: z.enum(SITE_THEME_KEYS as [string, ...string[]], { message: "theme" }),
  tagline: text(120),
  about: text(3000),
  foundedYear: z
    .string()
    .trim()
    .transform((s) => s.replace(/[০-৯]/g, (d) => String("০১২৩৪৫৬৭৮৯".indexOf(d))))
    .refine((s) => s === "" || (/^\d{4}$/.test(s) && Number(s) >= 1800 && Number(s) <= 2100), { message: "year" })
    .transform((s) => (s ? Number(s) : null)),
  headName: text(80),
  headTitle: text(60),
  headMessage: text(1500),
  showTeachers: z.boolean(),
  showStats: z.boolean(),
});
export type WebsiteInput = z.infer<typeof WebsiteInput>;

export const WEBSITE_TEXT_FIELDS = ["tagline", "about", "foundedYear", "headName", "headTitle", "headMessage"] as const;

export function parseWebsiteForm(formData: FormData) {
  const s = (k: string) => String(formData.get(k) ?? "");
  return WebsiteInput.safeParse({
    theme: s("theme"), tagline: s("tagline"), about: s("about"), foundedYear: s("foundedYear"),
    headName: s("headName"), headTitle: s("headTitle"), headMessage: s("headMessage"),
    showTeachers: formData.get("showTeachers") === "on", showStats: formData.get("showStats") === "on",
  });
}
