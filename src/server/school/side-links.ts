// The "important links" columns beside a school's public pages on wide screens (1760px and more,
// side-links.tsx): the left one quick links to the site's own pages, the right one government
// education sites — each list the school's own to arrange (settings: /admin/settings/website/side-links).
// Pure (no database): shared by the settings form, the server and the public page.
// A list is stored as JSON on SchoolWebsite (sideLeft / sideRight): null = the default list below,
// otherwise items in order — a built-in link { key } or the school's own { label, url }. A built-in
// link shows only while there is something to open (no "ভর্তি" while online admission is off, no
// board without a board in the school's profile).
import { z } from "zod";
import { BOARD_SITES } from "./site-links";

type Board = keyof typeof BOARD_SITES;

/** The site's own pages. */
export const PAGE_KEYS = ["admission", "notices", "results", "routine", "teachers", "committee", "facilities", "gallery", "login", "guardianLogin", "contact"] as const;
/** Government education sites ("directorate": DSHE, or DME / DTE for madrasah / technical schools). */
export const GOV_KEYS = ["directorate", "moedu", "board", "boardResults", "teachersPortal", "nctb", "portal"] as const;
export const SIDE_KEYS = [...PAGE_KEYS, ...GOV_KEYS] as const;
export type SideKey = (typeof SIDE_KEYS)[number];

export const DEFAULT_LEFT: SideKey[] = ["admission", "notices", "results", "routine", "contact"];
export const DEFAULT_RIGHT: SideKey[] = ["directorate", "moedu", "board", "boardResults", "teachersPortal", "nctb"];
export const MAX_SIDE_LINKS = 10;

export type SideItem = { key: SideKey } | { label: string; url: string };
export type SideSide = "left" | "right";
export const defaultSide = (side: SideSide): SideItem[] => (side === "left" ? DEFAULT_LEFT : DEFAULT_RIGHT).map((key) => ({ key }));

const PAGE_HREF: Record<(typeof PAGE_KEYS)[number], string> = {
  admission: "/admission", notices: "/notices", results: "/portal/results", routine: "/portal/routine",
  teachers: "/teachers", committee: "/committee", facilities: "/facilities", gallery: "/gallery",
  login: "/login", guardianLogin: "/login/otp", contact: "#site-contact",
};

/** A school's own link: a page of its site ("/notices/12") or an http(s) address. null when it isn't one. */
export function sideUrl(raw: string): string | null {
  const s = raw.trim();
  if (!s || s.length > 300) return null;
  if (s.startsWith("/")) return s.startsWith("//") || /\s/.test(s) ? null : s;
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(s) ? s : `https://${s}`);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    if (!url.hostname.includes(".")) return null;
    return url.toString();
  } catch {
    return null;
  }
}

const itemSchema = z.union([
  z.object({ key: z.enum(SIDE_KEYS) }).strict(),
  z.object({
    label: z.string().trim().min(1, "label").max(60, "label"),
    url: z.string().transform((s, ctx) => sideUrl(s) ?? (ctx.addIssue({ code: "custom", message: "url" }), z.NEVER)),
  }).strict(),
]);
/** One side's list as the settings form sends it: at most MAX_SIDE_LINKS, a built-in link once. */
export const sideListSchema = z.array(itemSchema).max(MAX_SIDE_LINKS, "tooMany")
  .refine((l) => { const keys = l.flatMap((i) => ("key" in i ? [i.key] : [])); return new Set(keys).size === keys.length; }, "twice");

/** The stored list, or the default when there is none (or it can't be read). */
export function sideList(stored: unknown, side: SideSide): SideItem[] {
  if (stored == null) return defaultSide(side);
  const r = sideListSchema.safeParse(stored);
  return r.success ? r.data : defaultSide(side);
}

/** Is this list the default one? (then it is stored as null and follows future defaults) */
export const isDefaultSide = (items: SideItem[], side: SideSide) => JSON.stringify(items) === JSON.stringify(defaultSide(side));

/** What the site has to open right now (siteNav), and the school's board (for the board links). */
/** `results`: the website's own result search (/results) is on — the "results" link opens it instead of the portal's. */
export type SideContext = { admission: boolean; teachers: boolean; committee: boolean; facilities: boolean; gallery: boolean; board: string | null; results?: boolean };

const boardOf = (board: string | null): Board | null => (board && Object.hasOwn(BOARD_SITES, board) ? (board as Board) : null);

/** The directorate's own key, by the board: madrasah → DME, technical → DTE, else DSHE. */
export function directorate(board: string | null): { key: "dshe" | "dme" | "dte"; href: string } {
  const b = boardOf(board);
  if (b === "Madrasah") return { key: "dme", href: "https://dme.gov.bd" };
  if (b === "Technical") return { key: "dte", href: "https://techedu.gov.bd" };
  return { key: "dshe", href: "https://dshe.gov.bd" };
}

/** A built-in link's message key under "site" (side.item.*, or boardSite.* for the school's board). */
export function sideLabelKey(key: SideKey, board: string | null): string {
  if (key === "directorate") return `side.item.${directorate(board).key}`;
  const b = boardOf(board);
  if (key === "board" && b) return `boardSite.${b}`;
  return `side.item.${key}`;
}

/** Is a built-in link there to open now? */
export function sideAvailable(key: SideKey, ctx: SideContext): boolean {
  switch (key) {
    case "admission": case "teachers": case "committee": case "facilities": case "gallery": return ctx[key];
    case "board": return !!boardOf(ctx.board);
    default: return true;
  }
}

export type SideLink = { id: string; href: string; external: boolean; labelKey?: string; label?: string };

/** The links one column shows, in order (empty: no column on that side). */
export function resolveSide(items: SideItem[], ctx: SideContext): SideLink[] {
  const out: SideLink[] = [];
  for (const [i, item] of items.entries()) {
    if ("label" in item) {
      out.push({ id: `own-${i}`, href: item.url, external: !item.url.startsWith("/"), label: item.label });
      continue;
    }
    const { key } = item;
    if (!sideAvailable(key, ctx)) continue;
    const href = key === "results" && ctx.results ? "/results"
      : key in PAGE_HREF ? PAGE_HREF[key as keyof typeof PAGE_HREF]
      : key === "directorate" ? directorate(ctx.board).href
      : key === "board" ? BOARD_SITES[boardOf(ctx.board)!]
      : GOV_HREF[key as keyof typeof GOV_HREF];
    out.push({ id: key, href, external: /^https?:/.test(href), labelKey: sideLabelKey(key, ctx.board) });
  }
  return out;
}

const GOV_HREF = {
  moedu: "https://moedu.gov.bd",
  boardResults: "http://www.educationboardresults.gov.bd",
  teachersPortal: "https://www.teachers.gov.bd",
  nctb: "https://nctb.gov.bd",
  portal: "https://bangladesh.gov.bd",
} as const;
