// The user manual's books (one per role) and who may read which — no database: the pages, the "?"
// button and the tests share it. A user reads the books of their own roles; the school's admin may
// read every staff book (to teach the others). The guardian's, the student's and the super admin's
// books come later (the portal and /super).
import type { Role } from "@prisma/client";

export const STAFF_BOOKS = ["admin", "office", "accountant", "classTeacher", "teacher", "librarian"] as const;
export const BOOKS = [...STAFF_BOOKS, "guardian", "student", "super"] as const;
export type Book = (typeof BOOKS)[number];
export const isBook = (v: string): v is Book => (BOOKS as readonly string[]).includes(v);

/** Each role's own book. */
export const BOOK_OF: Partial<Record<Role, Book>> = {
  ADMIN: "admin", OFFICE_STAFF: "office", ACCOUNTANT: "accountant", CLASS_TEACHER: "classTeacher", TEACHER: "teacher",
  LIBRARIAN: "librarian", GUARDIAN: "guardian", STUDENT: "student", SUPER_ADMIN: "super",
};

/** The books a user may read, their own first (in the order above). */
export function booksFor(roles: readonly Role[]): Book[] {
  const own = BOOKS.filter((b) => roles.some((r) => BOOK_OF[r] === b));
  if (!roles.includes("ADMIN")) return own;
  return [...own, ...STAFF_BOOKS.filter((b) => !own.includes(b))];
}

/** The user's own book (the first of their roles'). */
export const ownBook = (roles: readonly Role[]): Book | null => booksFor(roles).find((b) => roles.some((r) => BOOK_OF[r] === b)) ?? null;

/** A chapter's `books:` line: a book key, or "staff" for every staff book. */
export function expandBooks(list: string[]): Book[] {
  return [...new Set(list.flatMap((b) => (b === "staff" ? [...STAFF_BOOKS] : isBook(b) ? [b] : [])))];
}
