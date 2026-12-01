"use server";

// The library's books and copies (T16.1): library.manage (admin, librarian). Always `sdb`.
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getSchoolDb } from "@/lib/tenant";
import { assertPermission } from "@/server/auth/dal";
import { type BookField, COPY_CONDITIONS, COPY_HAND_STATUSES, type CopyField, parseBook, parseBookCsv, parseCopySpec } from "./book-schema";
import { addCopies, type BookPlanLine, createBook, importBooks, planBookImport, updateBook, updateCopy } from "./books";

const PATH = "/admin/library/books";
const BOOK_FIELDS = ["title", "author", "publisher", "edition", "year", "isbn", "language", "category", "price", "notes"] as const;
const COPY_FIELDS = ["count", "accessions", "shelf", "condition", "source", "acquiredOn"] as const;
const read = (formData: FormData, keys: readonly string[]): Record<string, string> => Object.fromEntries(keys.map((k) => [k, String(formData.get(k) ?? "")]));

export type BookFormState = { error?: string; values?: Record<string, string>; done?: boolean; at?: number };

/** A new book with its copies (→ its page), or changes to a book (`id`). */
export async function saveBookAction(_prev: BookFormState, formData: FormData): Promise<BookFormState> {
  await assertPermission("library.manage");
  const values: Record<string, string> = { ...read(formData, [...BOOK_FIELDS, ...COPY_FIELDS]), isActive: formData.get("isActive") === "on" ? "on" : "" };
  const b = parseBook((k: BookField) => values[k] ?? null);
  if (!b.ok) return { error: b.error, values, at: Date.now() };
  const { school, sdb } = await getSchoolDb();
  const id = Number(formData.get("id") ?? 0);
  if (id > 0) {
    const r = await updateBook(sdb, id, b.value, formData.get("isActive") === "on");
    if (!r.ok) return { error: r.error, values, at: Date.now() };
    revalidatePath(PATH, "layout");
    return { done: true, values, at: Date.now() };
  }
  const c = parseCopySpec((k: CopyField) => values[k] ?? null);
  if (!c.ok) return { error: c.error, values, at: Date.now() };
  const r = await createBook(sdb, school.id, b.value, c.value);
  if (!r.ok) return { error: r.error, values, at: Date.now() };
  revalidatePath(PATH, "layout");
  redirect(`${PATH}/${r.id}?new=${r.accessions.length}`);
}

export type CopiesState = { error?: string; values?: Record<string, string>; added?: string[]; at?: number };

/** More copies of a book (bound: the book). */
export async function addCopiesAction(bookId: number, _prev: CopiesState, formData: FormData): Promise<CopiesState> {
  await assertPermission("library.manage");
  const values = read(formData, COPY_FIELDS);
  const c = parseCopySpec((k: CopyField) => values[k] ?? null);
  if (!c.ok) return { error: c.error, values, at: Date.now() };
  const { school, sdb } = await getSchoolDb();
  const r = await addCopies(sdb, school.id, bookId, c.value);
  if (!r.ok) return { error: r.error, values, at: Date.now() };
  revalidatePath(PATH, "layout");
  return { added: r.accessions, at: Date.now() };
}

export type CopyState = { error?: string; done?: boolean; at?: number };

/** One copy: shelf, condition, status by hand, note (bound: the copy). */
export async function updateCopyAction(copyId: number, _prev: CopyState, formData: FormData): Promise<CopyState> {
  await assertPermission("library.manage");
  const shelf = String(formData.get("shelf") ?? "").replace(/\s+/g, " ").trim();
  const notes = String(formData.get("notes") ?? "").replace(/\s+/g, " ").trim();
  const condition = String(formData.get("condition") ?? "") as (typeof COPY_CONDITIONS)[number];
  const status = String(formData.get("status") ?? "") as (typeof COPY_HAND_STATUSES)[number];
  if ([...shelf].length > 40) return { error: "shelf", at: Date.now() };
  if ([...notes].length > 300) return { error: "notes", at: Date.now() };
  if (!COPY_CONDITIONS.includes(condition)) return { error: "condition", at: Date.now() };
  if (!COPY_HAND_STATUSES.includes(status)) return { error: "status", at: Date.now() };
  const { sdb } = await getSchoolDb();
  const r = await updateCopy(sdb, copyId, { shelf: shelf || null, condition, status, notes: notes || null });
  if (!r.ok) return { error: r.error, at: Date.now() };
  revalidatePath(PATH, "layout");
  return { done: true, at: Date.now() };
}

export type BookImportState = { error?: string; missing?: string[]; lines?: BookPlanLine[]; books?: number; copies?: number; saved?: boolean; at?: number };

/** A CSV of books: check (preview), then save the good lines. */
export async function importBooksAction(_prev: BookImportState, formData: FormData): Promise<BookImportState> {
  await assertPermission("library.manage");
  const text = String(formData.get("csv") ?? "");
  if (text.length > 600_000) return { error: "tooBig", at: Date.now() };
  const parsed = parseBookCsv(text);
  if (!parsed.ok) return { error: parsed.error, missing: parsed.missing, at: Date.now() };
  const { school, sdb } = await getSchoolDb();
  if (formData.get("intent") !== "save") return { lines: await planBookImport(sdb, parsed.lines), at: Date.now() };
  const r = await importBooks(sdb, school.id, parsed.lines);
  revalidatePath(PATH, "layout");
  return { lines: r.plan, books: r.books, copies: r.copies, saved: true, at: Date.now() };
}
