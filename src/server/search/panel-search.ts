// The search box in the school panel (Ctrl+K; rules: panel-search-rules.ts). One query, every kind
// the user may see, at most `per` of each: the panel's pages, students (the student list's own
// search and the same teacher limit: studentScope), guardians, staff, receipts. Only names, codes,
// classes and the phone numbers the user's own pages already show; never NID, pay or bank details.
import "server-only";
import type { Role } from "@prisma/client";
import { NAV } from "@/app/admin/_nav/nav-items";
import { filterNav } from "@/components/shell/nav-types";
import { normalizeBdPhone, toEnglishDigits } from "@/lib/bangla";
import { can } from "@/server/auth/permissions";
import { forSchool } from "@/server/db/school-db";
import { schoolFeatures } from "@/server/school/plan-access";
import { searchTerms, termVariants } from "@/server/school/site-search-rules";
import { featureFor } from "@/server/services/plan-features";
import { listSessions, studentListWhere, studentScope } from "@/server/students/list";
import { parseStudentListParams } from "@/server/students/list-query";
import { booksFor } from "@/server/manual/books";
import { bookChapters } from "@/server/manual/manual";
import { chapterMatches, INNER_PAGES, pageMatches, panelKinds, studentActions, type PanelKind } from "./panel-search-rules";

export type PanelUser = { id: number; schoolId: number; roles: readonly Role[] };
export type PanelHit = {
  kind: PanelKind; id: string; title: string; sub?: string; href: string;
  badge?: "left"; actions?: { key: "collect" | "idCard"; href: string; newTab?: boolean }[];
};

/** Words from the request's language: the menu's names (both languages, to match either), the titles to show, numbers. */
export type PanelWords = {
  navNames: (key: string) => string[]; navTitle: (key: string) => string; innerTitle: (key: string) => string;
  num: (n: number) => string; money: (amount: string) => string;
  /** A manual book's name, shown under a chapter found (T24.8); without it the chapter shows alone. */
  bookName?: (book: string) => string;
};

/** Every word in one of the fields (or its other-digit twin). */
const every = (terms: string[], fields: string[]) => ({ AND: terms.map((t) => ({ OR: fields.flatMap((f) => termVariants(t).map((v) => ({ [f]: { contains: v } }))) })) });

export async function panelSearch(user: PanelUser, raw: string, words: PanelWords, per = 5): Promise<PanelHit[]> {
  const terms = searchTerms(raw);
  if (!terms) return [];
  const q = raw.trim().replace(/\s+/g, " ").slice(0, 60);
  const fees = (await schoolFeatures(user.schoolId)).has("fees"); // the plan's money module: receipts and "take fees"
  const kinds = new Set(panelKinds(user.roles).filter((k) => k !== "receipt" || fees));
  const sdb = forSchool(user.schoolId);
  const phone = /^\+?[\d০-৯\s-]+$/.test(q) ? normalizeBdPhone(toEnglishDigits(q)) : null;
  const digits = /[0-9০-৯]/.test(q) ? toEnglishDigits(q).replace(/\s+/g, "") : null;

  const [pages, students, guardians, staff, receipts] = await Promise.all([
    pagesFor(user, terms, words),
    kinds.has("student") ? studentsFor(user, q, per, words.num, fees) : [],
    kinds.has("guardian")
      ? sdb.guardian.findMany({
          where: phone ? { phone } : every(terms, ["name"]),
          orderBy: { id: "desc" }, take: per,
          select: { id: true, name: true, phone: true },
        })
      : [],
    kinds.has("staff")
      ? sdb.staff.findMany({
          where: phone ? { phone } : { OR: [every(terms, ["nameBn", "nameEn", "designation"]), ...(digits ? [{ indexNo: { contains: digits } }] : [])] },
          orderBy: [{ isActive: "desc" }, { id: "asc" }], take: per,
          select: { id: true, nameBn: true, nameEn: true, designation: true, isActive: true },
        })
      : [],
    kinds.has("receipt") && digits
      ? sdb.payment.findMany({
          where: { receiptNo: { contains: digits } },
          orderBy: { id: "desc" }, take: per,
          select: { id: true, receiptNo: true, amount: true, status: true, enrollment: { select: { student: { select: { nameBn: true } } } } },
        })
      : [],
  ]);
  return [
    ...pages,
    ...manualFor(user.roles, terms, words),
    ...students,
    ...guardians.map((g): PanelHit => ({ kind: "guardian", id: `guardian-${g.id}`, title: g.name, sub: g.phone, href: `/admin/guardians/${g.id}` })),
    ...staff.map((s): PanelHit => ({ kind: "staff", id: `staff-${s.id}`, title: s.nameBn || s.nameEn, sub: s.designation, href: `/admin/staff/${s.id}`, badge: s.isActive ? undefined : "left" })),
    ...receipts.map((r): PanelHit => ({
      kind: "receipt", id: `receipt-${r.id}`, title: r.receiptNo, sub: `${r.enrollment.student.nameBn} · ${words.money(r.amount.toString())}`, href: `/admin/fees/payments/${r.id}`, badge: r.status === "VALID" ? undefined : "left",
    })),
  ];
}

/** The menu's pages (and a few inside them) this user may open, whose names (either language) match; those the plan leaves out are skipped. */
async function pagesFor(user: PanelUser, terms: string[], words: PanelWords): Promise<PanelHit[]> {
  const features = await schoolFeatures(user.schoolId);
  const open = (p: Parameters<typeof featureFor>[0] | null) => { const f = p ? featureFor(p) : null; return !f || features.has(f); };
  const menu = filterNav(NAV, user.roles).flatMap((g) => g.items).filter((i) => i.ready && open(i.permission));
  const hits: PanelHit[] = [];
  for (const i of menu) {
    if (pageMatches(words.navNames(i.key), terms)) hits.push({ kind: "page", id: `page-${i.key}`, title: words.navTitle(i.key), href: i.href });
  }
  for (const p of INNER_PAGES) {
    if (!can(user.roles, p.permission) || !open(p.permission)) continue;
    if (pageMatches([...p.words], terms)) hits.push({ kind: "page", id: `page-${p.key}`, title: words.innerTitle(p.key), href: p.href });
  }
  return hits.slice(0, 6);
}

/** The manual's chapters this user may read whose title or a heading matches: their own book first, each chapter once. */
function manualFor(roles: readonly Role[], terms: string[], words: PanelWords, per = 4): PanelHit[] {
  const seen = new Set<string>();
  const hits: PanelHit[] = [];
  for (const book of booksFor(roles)) {
    for (const c of bookChapters(book)) {
      if (hits.length >= per) return hits;
      if (seen.has(c.slug)) continue;
      seen.add(c.slug);
      const headings = c.blocks.flatMap((b) => (b.t === "h2" || b.t === "h3" ? [b.v.map((x) => x.v).join("")] : []));
      if (chapterMatches({ title: c.title, headings }, terms)) {
        hits.push({ kind: "manual", id: `manual-${c.slug}`, title: c.title, sub: words.bookName?.(book), href: `/admin/manual/${book}/${c.slug}` });
      }
    }
  }
  return hits;
}

/** Students through the student list's own search (Student ID, guardian phone, roll, name) and the user's limit; the current session(s). */
async function studentsFor(user: PanelUser, q: string, per: number, num: (n: number) => string, fees: boolean): Promise<PanelHit[]> {
  const sdb = forSchool(user.schoolId);
  const { viewingIds } = await listSessions(sdb);
  const scope = await studentScope(sdb, user, viewingIds);
  const where = studentListWhere(parseStudentListParams({ q, status: "ALL" }), scope, viewingIds);
  const rows = await sdb.enrollment.findMany({
    where,
    orderBy: [{ student: { status: "asc" } }, { class: { order: "asc" } }, { section: { name: "asc" } }, { roll: "asc" }],
    take: per,
    select: { id: true, roll: true, class: { select: { nameBn: true } }, section: { select: { name: true } }, student: { select: { id: true, studentCode: true, nameBn: true, nameEn: true, status: true } } },
  });
  return rows.map((e) => ({
    kind: "student", id: `student-${e.student.id}`, title: e.student.nameBn || e.student.nameEn,
    sub: `${e.student.studentCode} · ${e.class.nameBn} ${e.section.name} · ${num(e.roll)}`,
    href: `/admin/students/${e.student.id}`, badge: e.student.status === "ACTIVE" ? undefined : "left",
    actions: e.student.status === "ACTIVE" ? studentActions(user.roles, { id: e.student.id, enrollmentId: e.id }).filter((a) => a.key !== "collect" || fees) : [],
  }));
}
