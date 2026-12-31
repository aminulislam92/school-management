// Who may see which files in the file manager (T18.3), with no database: each kind needs the
// permission of the page it belongs to (and that page's plan module), so the manager never shows
// a file the person couldn't already see where it is used. The page itself needs "file.manage".
import type { Role } from "@prisma/client";
import { can, type Permission } from "@/server/auth/permissions";
import type { PlanFeature } from "@/server/super/plan-schema";
import { FILE_KINDS, type FileKind } from "./file-kinds";

export const KIND_ACCESS: Record<FileKind, { permission: Permission; feature?: PlanFeature }> = {
  logo: { permission: "settings.manage" },
  signature: { permission: "settings.manage" },
  studentPhoto: { permission: "student.write" },
  staffPhoto: { permission: "staff.manage" },
  staffDocument: { permission: "staff.manage" },
  noticePdf: { permission: "notice.manage" },
  homeworkFile: { permission: "lessonPlan.approve", feature: "lessonplan" },
  applicantPhoto: { permission: "admission.manage", feature: "admission" },
  admissionDocument: { permission: "admission.manage", feature: "admission" },
  entryPhoto: { permission: "student.write" },
  siteSlide: { permission: "settings.manage" },
  siteHead: { permission: "settings.manage" },
  siteChair: { permission: "settings.manage" },
  siteMember: { permission: "settings.manage" },
  galleryPhoto: { permission: "settings.manage" },
  galleryThumb: { permission: "settings.manage" },
  siteFacility: { permission: "settings.manage" },
  sitePopup: { permission: "settings.manage" },
  siteVideo: { permission: "settings.manage" },
  expenseVoucher: { permission: "expense.manage", feature: "fees" },
  other: { permission: "settings.manage" },
};

/** The kinds these roles may see; `features` null = every module (no school plan to check). */
export function visibleKinds(roles: readonly Role[], features: ReadonlySet<PlanFeature> | null): FileKind[] {
  return FILE_KINDS.filter((k) => {
    const a = KIND_ACCESS[k];
    return can(roles, a.permission) && (!a.feature || !features || features.has(a.feature));
  });
}

/** Served without a signature (the school's website): the logo and the home page's pictures. */
export const isPublicKind = (kind: string) => kind === "logo" || kind.startsWith("site") || kind === "galleryPhoto" || kind === "galleryThumb";

/** "oldUnused" (T18.10): unused and uploaded more than 30 days ago (a picture just uploaded, not yet placed, is spared). */
export const FILE_STATUSES = ["all", "used", "unused", "oldUnused"] as const;
export const OLD_UNUSED_DAYS = 30;
/** "big" (T18.9): pictures over 500 KB — the ones worth shrinking. */
export const FILE_SIZES = ["all", "big"] as const;
export const BIG_BYTES = 500 * 1024;
export const FILE_SORTS = ["new", "old", "big"] as const;
export const FILES_PAGE_SIZE = 50;

export type FileQuery = { kind: FileKind | null; status: (typeof FILE_STATUSES)[number]; size: (typeof FILE_SIZES)[number]; sort: (typeof FILE_SORTS)[number]; q: string; page: number };

/** The page's search params → a query (anything unknown → the default). */
export function parseFileQuery(sp: Record<string, string | string[] | undefined>): FileQuery {
  const one = (k: string) => (Array.isArray(sp[k]) ? sp[k]?.[0] : sp[k]) ?? "";
  const pick = <T extends string>(list: readonly T[], v: string, d: T) => ((list as readonly string[]).includes(v) ? (v as T) : d);
  const page = Number(one("page"));
  return {
    kind: (FILE_KINDS as readonly string[]).includes(one("kind")) ? (one("kind") as FileKind) : null,
    status: pick(FILE_STATUSES, one("status"), "all"),
    size: pick(FILE_SIZES, one("size"), "all"),
    sort: pick(FILE_SORTS, one("sort"), "new"),
    q: one("q").trim().slice(0, 100),
    page: Number.isInteger(page) && page > 0 ? page : 1,
  };
}

/** The address of a page of the list with these filters (the defaults left out). */
export function filesHref(q: FileQuery, change: Partial<FileQuery> = {}) {
  const v = { ...q, ...change };
  const p = new URLSearchParams();
  if (v.kind) p.set("kind", v.kind);
  if (v.status !== "all") p.set("status", v.status);
  if (v.size !== "all") p.set("size", v.size);
  if (v.sort !== "new") p.set("sort", v.sort);
  if (v.q) p.set("q", v.q);
  if (v.page > 1) p.set("page", String(v.page));
  const s = p.toString();
  return s ? `/admin/files?${s}` : "/admin/files";
}
