// The student list's rules, without the database (so they are easy to test):
// - reading the filters from the address (?classId=3&q=রহিম&page=2),
// - what a search box entry means (Student ID, phone, roll/number, or a name),
// - which rows a user may see (office: all; teacher: own classes; class teacher: own sections).
import type { Prisma, Role } from "@prisma/client";
import { normalizeBdPhone, toEnglishDigits } from "@/lib/bangla";

export const PAGE_SIZE = 25;
/** DROPOUT = left without a TC because they stopped studying (T5.8a), a part of LEFT. */
export const STATUS_FILTERS = ["ACTIVE", "LEFT", "DROPOUT", "GRADUATED", "ALL"] as const;
export type StatusFilter = (typeof STATUS_FILTERS)[number];
export const GENDER_FILTERS = ["MALE", "FEMALE", "OTHER"] as const;
export type GenderFilter = (typeof GENDER_FILTERS)[number];

export type StudentListQuery = {
  /** Missing = the current session(s): a school with a college has one SCHOOL and one COLLEGE session at once. */
  sessionId?: number;
  classId?: number;
  sectionId?: number;
  /** বিজ্ঞান / মানবিক / ব্যবসায় শিক্ষা — the group of the enrollment (classes 9–12). */
  groupId?: number;
  /** ছাত্র / ছাত্রী — missing = everyone. */
  gender?: GenderFilter;
  status: StatusFilter;
  q: string;
  page: number;
};

type Params = Record<string, string | string[] | undefined>;

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
const posInt = (v: string | string[] | undefined, max = 1_000_000_000) => {
  const s = toEnglishDigits(one(v)).trim();
  if (!/^\d{1,10}$/.test(s)) return undefined;
  const n = Number(s);
  return n >= 1 && n <= max ? n : undefined;
};

/** Never throws: anything odd in the address is simply ignored. */
export function parseStudentListParams(params: Params): StudentListQuery {
  const status = one(params.status);
  const gender = one(params.gender);
  return {
    sessionId: posInt(params.sessionId),
    classId: posInt(params.classId),
    sectionId: posInt(params.sectionId),
    groupId: posInt(params.groupId),
    gender: (GENDER_FILTERS as readonly string[]).includes(gender) ? (gender as GenderFilter) : undefined,
    status: (STATUS_FILTERS as readonly string[]).includes(status) ? (status as StatusFilter) : "ACTIVE",
    q: one(params.q).trim().replace(/\s+/g, " ").slice(0, 60),
    page: posInt(params.page, 10_000) ?? 1,
  };
}

/** The address for the same list with some filters changed. Empty values and defaults are left out. */
export function listHref(query: StudentListQuery, change: Partial<StudentListQuery> = {}): string {
  const q = { ...query, ...change };
  const sp = new URLSearchParams();
  if (q.sessionId) sp.set("sessionId", String(q.sessionId));
  if (q.classId) sp.set("classId", String(q.classId));
  if (q.sectionId) sp.set("sectionId", String(q.sectionId));
  if (q.groupId) sp.set("groupId", String(q.groupId));
  if (q.gender) sp.set("gender", q.gender);
  if (q.status !== "ACTIVE") sp.set("status", q.status);
  if (q.q) sp.set("q", q.q);
  if (q.page > 1) sp.set("page", String(q.page));
  const s = sp.toString();
  return s ? `/admin/students?${s}` : "/admin/students";
}

export type SearchTerm =
  | { kind: "none" }
  | { kind: "code"; value: string } // 2026-0007 (also typed as 2026-7 or ২০২৬-৭)
  | { kind: "phone"; value: string } // a guardian's mobile number
  | { kind: "number"; value: string } // roll, part of a Student ID, or a birth registration number
  | { kind: "name"; value: string };

export function interpretSearch(raw: string): SearchTerm {
  const q = toEnglishDigits(raw).trim();
  if (!q) return { kind: "none" };
  const code = /^(\d{4})-(\d{1,6})$/.exec(q);
  if (code) return { kind: "code", value: `${code[1]}-${code[2].padStart(4, "0")}` };
  // the ID card's barcode: the same code without its dash ("20260903")
  const scanned = /^((?:19|20)\d{2})(\d{4,6})$/.exec(q);
  if (scanned) return { kind: "code", value: `${scanned[1]}-${scanned[2]}` };
  if (/^\+?[\d\s-]+$/.test(q)) {
    const phone = normalizeBdPhone(q);
    if (phone) return { kind: "phone", value: phone };
    return { kind: "number", value: q.replace(/\D/g, "") };
  }
  return { kind: "name", value: q };
}

/** The search as a condition on Enrollment rows. */
export function searchWhere(term: SearchTerm): Prisma.EnrollmentWhereInput | undefined {
  switch (term.kind) {
    case "none":
      return undefined;
    case "code":
      return { student: { studentCode: term.value } };
    case "phone":
      return { student: { guardians: { some: { guardian: { phone: term.value } } } } };
    case "number": {
      const or: Prisma.EnrollmentWhereInput[] = [
        { student: { studentCode: { contains: term.value } } },
        { student: { birthRegNo: { startsWith: term.value } } },
      ];
      if (term.value.length <= 4) or.unshift({ roll: Number(term.value) });
      return { OR: or };
    }
    case "name":
      // MySQL's utf8mb4 collation ignores case: "rahim" finds "Rahim".
      return { student: { OR: [{ nameBn: { contains: term.value } }, { nameEn: { contains: term.value } }] } };
  }
}

/** Which students a user may see in the list. */
export type StudentScope =
  | { all: true }
  | { all: false; classIds: number[]; sectionIds: number[] };

const SEE_ALL: readonly Role[] = ["ADMIN", "OFFICE_STAFF", "ACCOUNTANT"];

/** Office roles see everyone; teachers only what they are assigned to (looked up in the database). */
export const seesAllStudents = (roles: readonly Role[]) => roles.some((r) => SEE_ALL.includes(r));

/**
 * From the teacher's assignments in the sessions being viewed:
 * TEACHER → every section of a class where they teach a subject ("own class"),
 * CLASS_TEACHER → the sections they are class teacher of ("own section").
 * A user with both roles gets both.
 */
export function teacherScope(
  roles: readonly Role[],
  assigned: { subjectClassIds: number[]; classTeacherSectionIds: number[] },
): StudentScope {
  if (seesAllStudents(roles)) return { all: true };
  return {
    all: false,
    classIds: roles.includes("TEACHER") ? [...new Set(assigned.subjectClassIds)] : [],
    sectionIds: roles.includes("CLASS_TEACHER") ? [...new Set(assigned.classTeacherSectionIds)] : [],
  };
}

export function scopeWhere(scope: StudentScope): Prisma.EnrollmentWhereInput | undefined {
  if (scope.all) return undefined;
  const or: Prisma.EnrollmentWhereInput[] = [];
  if (scope.classIds.length) or.push({ classId: { in: scope.classIds } });
  if (scope.sectionIds.length) or.push({ sectionId: { in: scope.sectionIds } });
  return or.length ? { OR: or } : { id: { in: [] } }; // nothing assigned → nothing
}

export const isEmptyScope = (scope: StudentScope) => !scope.all && scope.classIds.length === 0 && scope.sectionIds.length === 0;

export const pageCount = (total: number) => Math.max(1, Math.ceil(total / PAGE_SIZE));
