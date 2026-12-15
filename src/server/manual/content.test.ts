// npm test — the manual's chapters themselves (src/content/manual/bn): each in a book, a real
// permission, a page that exists, a demo role there is a demo login for, and every "দেখিয়ে দিন"
// step pointing at an id the code really has — so a moved button fails here, not in front of a school.
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { PERMISSIONS } from "@/server/auth/permissions";
import { expandBooks } from "./books";
import { parseChapter } from "./markdown";

const ROOT = process.cwd();
const DIR = path.join(ROOT, "src/content/manual/bn");
const chapters = readdirSync(DIR).filter((f) => f.endsWith(".md")).map((f) => parseChapter(f.slice(0, -3), readFileSync(path.join(DIR, f), "utf8")));

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const full = path.join(dir, f);
    return statSync(full).isDirectory() ? walk(full) : [full];
  });
}
const appFiles = walk(path.join(ROOT, "src/app"));
/** "/admin/fees/types" for src/app/admin/fees/(setup)/types/page.tsx — route groups don't count. */
const routes = new Set(appFiles.filter((f) => f.endsWith("page.tsx")).map((f) => "/" + path.relative(path.join(ROOT, "src/app"), path.dirname(f)).split(path.sep).filter((s) => !/^\(.*\)$/.test(s)).join("/")));
const ids = new Set(walk(path.join(ROOT, "src")).filter((f) => f.endsWith(".tsx")).flatMap((f) => [...readFileSync(f, "utf8").matchAll(/\bid="([\w-]+)"/g)].map((m) => m[1])));

describe("manual chapters", () => {
  it("there are some, each with a title and a book", () => {
    expect(chapters.length).toBeGreaterThan(3);
    for (const c of chapters) {
      expect(c.title, c.slug).not.toBe(c.slug);
      expect(expandBooks(c.books).length, c.slug).toBeGreaterThan(0);
    }
  });

  it("their permission, page and demo role are real", () => {
    for (const c of chapters) {
      if (c.permission) expect(Object.keys(PERMISSIONS), c.slug).toContain(c.permission);
      if (c.page) expect(routes.has(c.page), `${c.slug}: ${c.page}`).toBe(true);
      if (c.demo) expect(["ADMIN", "TEACHER", "ACCOUNTANT", "GUARDIAN", "STUDENT"], c.slug).toContain(c.demo);
    }
  });

  it("every tour step points at an id the code has, on a chapter with a page", () => {
    for (const c of chapters.filter((x) => x.tour.length)) {
      expect(c.page, c.slug).toBeTruthy();
      for (const s of c.tour) expect(ids.has(s.target), `${c.slug}: #${s.target}`).toBe(true);
    }
  });
});
