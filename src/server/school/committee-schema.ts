// The committee member form (/admin/settings/website/committee). No database: the form and the server share it.
import { z } from "zod";
import { normalizeBdPhone } from "@/lib/bangla";

export const MAX_MEMBERS = 30;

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
});
export type MemberInput = z.infer<typeof MemberInput>;

export function parseMemberForm(f: FormData) {
  return MemberInput.safeParse({
    name: String(f.get("name") ?? ""),
    post: String(f.get("post") ?? ""),
    phone: String(f.get("phone") ?? ""),
    showPhone: f.get("showPhone") === "on",
  });
}

/** Offered in the post box (any text is allowed). */
export const COMMITTEE_POSTS = ["সভাপতি", "সহ-সভাপতি", "সদস্য সচিব (প্রধান শিক্ষক)", "অভিভাবক সদস্য", "শিক্ষক প্রতিনিধি", "দাতা সদস্য", "সংরক্ষিত মহিলা অভিভাবক সদস্য", "কো-অপ্ট সদস্য", "সদস্য"] as const;
