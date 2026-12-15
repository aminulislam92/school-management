// The user manual (books.ts, markdown.ts): the chapters read from src/content/manual/bn once per
// server start (they ship with the code: next.config's outputFileTracingIncludes), and what a user
// may open — their books, a book's chapters in order, the chapter a panel page's "?" opens, the
// "দেখিয়ে দিন" tours, and the link to practise in the demo school.
import "server-only";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import type { Role } from "@prisma/client";
import { db } from "@/lib/db";
import { booksFor, expandBooks, type Book } from "./books";
import { chapterForPath, parseChapter, type Chapter } from "./markdown";

export const MANUAL_DIR = path.join(process.cwd(), "src/content/manual/bn");
const PUBLIC_DIR = path.join(process.cwd(), "public");

let loaded: (Chapter & { inBooks: Book[] })[] | null = null;

/** Every chapter (read once; in development every time, so edits show at once). */
export function allChapters() {
  if (loaded && process.env.NODE_ENV === "production") return loaded;
  loaded = readdirSync(MANUAL_DIR)
    .filter((f) => f.endsWith(".md"))
    .map((f) => parseChapter(f.replace(/\.md$/, ""), readFileSync(path.join(MANUAL_DIR, f), "utf8")))
    // a video not recorded yet (scripts/manual-videos.ts) is left out until its file is there
    .map((c) => ({ ...c, blocks: c.blocks.filter((b) => b.t !== "video" || existsSync(path.join(PUBLIC_DIR, b.src))) }))
    .map((c) => ({ ...c, inBooks: expandBooks(c.books) }))
    .sort((a, b) => a.order - b.order || a.slug.localeCompare(b.slug));
  return loaded;
}

/** A book's chapters, in order. */
export const bookChapters = (book: Book) => allChapters().filter((c) => c.inBooks.includes(book));

/** A chapter of a book this user may read; null otherwise. */
export function readableChapter(roles: readonly Role[], book: Book, slug: string) {
  if (!booksFor(roles).includes(book)) return null;
  return bookChapters(book).find((c) => c.slug === slug) ?? null;
}

/** For the "?" button and the tours: the chapters (of the books this user may read) that explain a page. */
export function pageHelp(roles: readonly Role[]) {
  const own = booksFor(roles); // their own book first: its chapter wins for a page two books explain
  const seen = new Set<string>();
  const out: { page: string; book: Book; slug: string; title: string; tour: Chapter["tour"] }[] = [];
  for (const book of own) {
    for (const c of bookChapters(book)) {
      if (!c.page || seen.has(c.slug)) continue;
      seen.add(c.slug);
      out.push({ page: c.page, book, slug: c.slug, title: c.title, tour: c.tour });
    }
  }
  return out;
}

/** The chapter that explains this address, for a server page. */
export const helpFor = (roles: readonly Role[], pathname: string) => chapterForPath(pageHelp(roles), pathname);

/**
 * "Try it in the demo school": that school's login page with the role's button marked (demo-logins.tsx).
 * Built from this request's own address (the demo school is another subdomain of the same domain).
 * null when there is no demo school, or this school is it.
 */
export async function demoLoginHref(host: string, proto: string, currentSchoolId: number, role: string | null) {
  const demo = await db.school.findFirst({ where: { isDemo: true, status: "ACTIVE" }, orderBy: { id: "asc" }, select: { id: true, code: true } });
  if (!demo) return null;
  const query = role ? `?as=${encodeURIComponent(role)}` : "";
  if (demo.id === currentSchoolId) return `/login${query}`;
  const [name, port] = host.split(":");
  const root = process.env.ROOT_DOMAIN || name.split(".").slice(1).join(".");
  if (!root) return null;
  return `${proto}://${demo.code}.${root}${port ? `:${port}` : ""}/login${query}`;
}
