// Income and expense heads (খাত, T21.1), no database: the list a school starts with and the form's
// rules. Fee money is not here (it comes from the receipts); an MPO salary paid by the government
// doesn't pass through the school, so "salary" means the school's own part.
import type { FinanceKind } from "@prisma/client";

export const FINANCE_KINDS = ["INCOME", "EXPENSE"] as const satisfies readonly FinanceKind[];
export const MAX_HEADS = 60; // a kind

export const DEFAULT_HEADS: Record<FinanceKind, { bn: string; en: string }[]> = {
  INCOME: [
    { bn: "সরকারি অনুদান", en: "Government grant" },
    { bn: "উন্নয়ন অনুদান (SLIP ইত্যাদি)", en: "Development grant (SLIP etc.)" },
    { bn: "দান ও অনুদান", en: "Donations" },
    { bn: "ভাড়া আয় (দোকান, হল)", en: "Rent (shops, hall)" },
    { bn: "ফরম ও কাগজ বিক্রি", en: "Sale of forms and papers" },
    { bn: "ব্যাংক সুদ", en: "Bank interest" },
    { bn: "অন্যান্য আয়", en: "Other income" },
  ],
  EXPENSE: [
    { bn: "বেতন-ভাতা (স্কুলের অংশ)", en: "Salaries (school's part)" },
    { bn: "বিদ্যুৎ বিল", en: "Electricity" },
    { bn: "পানি ও গ্যাস", en: "Water and gas" },
    { bn: "ইন্টারনেট ও ফোন", en: "Internet and phone" },
    { bn: "স্টেশনারি ও ছাপা", en: "Stationery and printing" },
    { bn: "পরীক্ষার খরচ", en: "Exam costs" },
    { bn: "মেরামত ও রক্ষণাবেক্ষণ", en: "Repairs and upkeep" },
    { bn: "পরিষ্কার-পরিচ্ছন্নতা", en: "Cleaning" },
    { bn: "অনুষ্ঠান ও উৎসব", en: "Events" },
    { bn: "যাতায়াত", en: "Travel" },
    { bn: "ভাড়া", en: "Rent" },
    { bn: "আসবাব ও সরঞ্জাম", en: "Furniture and equipment" },
    { bn: "খেলাধুলা", en: "Sports" },
    { bn: "ব্যাংক চার্জ", en: "Bank charges" },
    { bn: "অন্যান্য খরচ", en: "Other expenses" },
  ],
};

const clean = (s: string) => s.trim().replace(/\s+/g, " ");

/** A head's names: Bangla 2–60 (required), English up to 60. */
export function parseHeadForm(v: { nameBn: string; nameEn: string }): { ok: true; data: { nameBn: string; nameEn: string | null } } | { ok: false; errors: Record<string, string> } {
  const nameBn = clean(v.nameBn);
  const nameEn = clean(v.nameEn);
  const errors: Record<string, string> = {};
  if ([...nameBn].length < 2 || [...nameBn].length > 60) errors.nameBn = "nameBn";
  if ([...nameEn].length > 60) errors.nameEn = "nameEn";
  return Object.keys(errors).length ? { ok: false, errors } : { ok: true, data: { nameBn, nameEn: nameEn || null } };
}

/** The head's name for the reader's language. */
export const headName = (h: { nameBn: string; nameEn: string | null }, bn: boolean) => (bn ? h.nameBn : h.nameEn || h.nameBn);
