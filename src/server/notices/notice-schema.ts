// Notices (US-8.1, T5.12): the form's rules and who may read which notice. No database here,
// so the form imports it and the rules have tests.
//   ALL                 everyone: staff, students, guardians
//   STAFF               teachers and staff only
//   STUDENTS_GUARDIANS  every student and guardian (the admin still sees it on the notices page)
//   CLASS / SECTION     students and guardians of that class / section (this year)
import type { NoticeAudience, Prisma } from "@prisma/client";
import { toEnglishDigits } from "@/lib/bangla";

export const AUDIENCES = ["ALL", "STAFF", "STUDENTS_GUARDIANS", "CLASS", "SECTION"] as const satisfies readonly NoticeAudience[];
export const TITLE_MAX = 150;
export const BODY_MAX = 5000;
export const ATTACHMENT_MAX_BYTES = 5 * 1024 * 1024;

export type NoticeInput = { title: string; body: string; audience: NoticeAudience; classId: number | null; sectionId: number | null; onWebsite: boolean };

const id = (v: FormDataEntryValue | null) => {
  const s = toEnglishDigits(String(v ?? "")).trim();
  return /^\d{1,9}$/.test(s) && Number(s) > 0 ? Number(s) : null;
};

export function parseNoticeForm(f: FormData): { ok: true; data: NoticeInput } | { ok: false; errors: Record<string, string> } {
  const title = String(f.get("title") ?? "").replace(/\s+/g, " ").trim();
  const body = String(f.get("body") ?? "").replace(/\r\n/g, "\n").trim();
  const audience = String(f.get("audience") ?? "") as NoticeAudience;
  const errors: Record<string, string> = {};
  if ([...title].length < 2) errors.title = "required";
  else if ([...title].length > TITLE_MAX) errors.title = "long";
  if (!body) errors.body = "required";
  else if ([...body].length > BODY_MAX) errors.body = "long";
  if (!(AUDIENCES as readonly string[]).includes(audience)) errors.audience = "audience";
  const classId = audience === "CLASS" ? id(f.get("classId")) : null;
  const sectionId = audience === "SECTION" ? id(f.get("sectionId")) : null;
  if (audience === "CLASS" && !classId) errors.classId = "classId";
  if (audience === "SECTION" && !sectionId) errors.sectionId = "sectionId";
  // Only a notice for everyone can also go on the public home page (T6.8).
  const onWebsite = audience === "ALL" && f.get("onWebsite") === "on";
  return Object.keys(errors).length ? { ok: false, errors } : { ok: true, data: { title, body, audience, classId, sectionId, onWebsite } };
}

/** Who is reading: staff, or a student/guardian with this year's classes and sections. */
export type NoticeViewer = { kind: "staff" } | { kind: "family"; classIds: number[]; sectionIds: number[] };

/** The published notices this viewer may read (the caller adds the school: always through `sdb`). */
export function noticeWhere(v: NoticeViewer): Prisma.NoticeWhereInput {
  const published = { publishedAt: { not: null } };
  if (v.kind === "staff") return { ...published, audience: { in: ["ALL", "STAFF"] } };
  return {
    ...published,
    OR: [
      { audience: { in: ["ALL", "STUDENTS_GUARDIANS"] } },
      ...(v.classIds.length ? [{ audience: "CLASS" as const, classId: { in: v.classIds } }] : []),
      ...(v.sectionIds.length ? [{ audience: "SECTION" as const, sectionId: { in: v.sectionIds } }] : []),
    ],
  };
}

/** The same rule for one notice already loaded (for an attachment link). */
export function mayRead(v: NoticeViewer, n: { audience: NoticeAudience; classId: number | null; sectionId: number | null; publishedAt: Date | null }): boolean {
  if (!n.publishedAt) return false;
  if (v.kind === "staff") return n.audience === "ALL" || n.audience === "STAFF";
  if (n.audience === "ALL" || n.audience === "STUDENTS_GUARDIANS") return true;
  if (n.audience === "CLASS") return n.classId !== null && v.classIds.includes(n.classId);
  if (n.audience === "SECTION") return n.sectionId !== null && v.sectionIds.includes(n.sectionId);
  return false;
}

/** A PDF starts with "%PDF-". */
export const looksLikePdf = (b: Uint8Array) => b.length > 5 && b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46 && b[4] === 0x2d;
