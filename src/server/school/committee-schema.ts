// The committee member form (/admin/settings/website/committee). No database: the form and the server share it.
import { z } from "zod";
import { normalizeBdPhone } from "@/lib/bangla";

export const MAX_MEMBERS = 30;

const optional = (max: number, message: string) =>
  z.string().transform((s) => s.replace(/\s+/g, " ").trim()).pipe(z.string().max(max, { message })).transform((s) => s || null);

export const MemberInput = z.object({
  name: z.string().trim().min(2, { message: "name" }).max(100, { message: "name" }),
  post: z.string().trim().min(2, { message: "post" }).max(80, { message: "post" }),
  phone: z.string().transform((s, ctx) => {
    if (!s.trim()) return null;
    const phone = normalizeBdPhone(s);
    if (!phone) {
      ctx.addIssue({ code: "custom", message: "phone" });
      return z.NEVER;
    }
    return phone;
  }),
  showPhone: z.boolean(),
  // the window on the website: what they studied, what they do, where they live (only when ticked)
  qualification: optional(120, "qualification"),
  occupation: optional(80, "occupation"),
  presentAddress: optional(300, "address"),
  permanentAddress: optional(300, "address"),
  showAddress: z.boolean(),
});
export type MemberInput = z.infer<typeof MemberInput>;

export function parseMemberForm(f: FormData) {
  return MemberInput.safeParse({
    name: String(f.get("name") ?? ""),
    post: String(f.get("post") ?? ""),
    phone: String(f.get("phone") ?? ""),
    showPhone: f.get("showPhone") === "on",
    qualification: String(f.get("qualification") ?? ""),
    occupation: String(f.get("occupation") ?? ""),
    presentAddress: String(f.get("presentAddress") ?? ""),
    // "same as present" copies it
    permanentAddress: f.get("sameAddress") === "on" ? String(f.get("presentAddress") ?? "") : String(f.get("permanentAddress") ?? ""),
    showAddress: f.get("showAddress") === "on",
  });
}

/** Offered in the post box (any text is allowed). */
/** Offered in the occupation box (any text is allowed). */
export const OCCUPATIONS = ["ব্যবসা", "কৃষি", "চাকরি (সরকারি)", "চাকরি (বেসরকারি)", "শিক্ষকতা", "আইন পেশা", "চিকিৎসা", "প্রবাসী", "গৃহিণী", "অবসরপ্রাপ্ত", "জনপ্রতিনিধি", "সমাজসেবা"] as const;

export const COMMITTEE_POSTS = ["সভাপতি", "সহ-সভাপতি", "সদস্য সচিব (প্রধান শিক্ষক)", "অভিভাবক সদস্য", "শিক্ষক প্রতিনিধি", "দাতা সদস্য", "সংরক্ষিত মহিলা অভিভাবক সদস্য", "কো-অপ্ট সদস্য", "সদস্য"] as const;
