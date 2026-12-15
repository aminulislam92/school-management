// The search box in the school panel (Ctrl+K) — the rules, no database: which kinds a user may
// search (by permission; a teacher's own sections are checked next to the data), the panel's pages
// a query names (the menu, plus a few pages inside it), and what a student's row lets them do.
import type { Role } from "@prisma/client";
import { can, type Permission } from "@/server/auth/permissions";
import { seesAllStudents } from "@/server/students/list-query";

export type PanelKind = "page" | "manual" | "student" | "guardian" | "staff" | "receipt";

/** The kinds this user may search: students (teachers: own classes, checked in the query), guardians and staff (the office), receipts (who takes fees). */
export function panelKinds(roles: readonly Role[]): PanelKind[] {
  return [
    "page",
    ...(can(roles, "student.read") ? (["student"] as const) : []),
    ...(can(roles, "student.write") && seesAllStudents(roles) ? (["guardian"] as const) : []),
    ...(can(roles, "staff.manage") ? (["staff"] as const) : []),
    ...(can(roles, "fee.collect") ? (["receipt"] as const) : []),
  ];
}

/** What a student's row offers besides the profile: taking fees, the ID card. */
export function studentActions(roles: readonly Role[], s: { id: number; enrollmentId: number }) {
  return [
    ...(can(roles, "fee.collect") ? [{ key: "collect" as const, href: `/admin/fees/collect?e=${s.enrollmentId}` }] : []),
    ...(can(roles, "certificate.print") ? [{ key: "idCard" as const, href: `/api/pdf/id-cards?studentId=${s.id}`, newTab: true }] : []),
  ];
}

/** Pages inside the menu's pages that people look for by name (the menu itself is searched too). */
export const INNER_PAGES: { key: string; href: string; permission: Permission; words: string[] }[] = [
  { key: "newStudent", href: "/admin/students/new", permission: "student.write", words: ["নতুন শিক্ষার্থী", "ভর্তি করুন", "new student", "add student"] },
  { key: "idCards", href: "/admin/students/id-cards", permission: "certificate.print", words: ["আইডি কার্ড", "পরিচয়পত্র", "id card", "id cards"] },
  { key: "promotion", href: "/admin/students/promotion", permission: "student.promote", words: ["প্রমোশন", "উত্তীর্ণ", "promotion", "promote"] },
  { key: "payments", href: "/admin/fees/payments", permission: "fee.collect", words: ["রসিদ", "পেমেন্ট", "receipt", "receipts", "payments"] },
  { key: "feeTypes", href: "/admin/fees/types", permission: "fee.setup", words: ["ফির ধরন", "ফি সেটআপ", "fee type", "fee setup"] },
  { key: "discounts", href: "/admin/fees/discounts", permission: "fee.setup", words: ["ছাড়", "উপবৃত্তি", "discount", "scholarship"] },
  { key: "invoices", href: "/admin/fees/invoices", permission: "fee.setup", words: ["ইনভয়েস", "বিল তৈরি", "invoice", "invoices"] },
  { key: "lateFees", href: "/admin/settings/late-fees", permission: "settings.manage", words: ["লেট ফি", "বিলম্ব ফি", "late fee"] },
  { key: "website", href: "/admin/settings/website", permission: "settings.manage", words: ["ওয়েবসাইট", "সাইট", "website", "slider", "স্লাইডার"] },
  { key: "schoolProfile", href: "/admin/settings/school", permission: "settings.manage", words: ["স্কুলের তথ্য", "লোগো", "school profile", "logo", "eiin"] },
  { key: "newStaff", href: "/admin/staff/new", permission: "staff.manage", words: ["নতুন শিক্ষক", "নতুন কর্মচারী", "new staff", "add teacher"] },
];

const lower = (s: string) => s.toLowerCase();

/** Does a page (its names and words) answer the query? Each word of the query starts a word of one of its names, or is inside it. */
export function pageMatches(names: string[], terms: string[]): boolean {
  const hay = names.map(lower);
  return terms.every((t) => hay.some((h) => h.includes(lower(t))));
}

/** Does a manual chapter answer the query? Every word in its title or one of its headings (T24.8). */
export function chapterMatches(c: { title: string; headings: string[] }, terms: string[]): boolean {
  return pageMatches([c.title, ...c.headings], terms);
}
