// The library's books and copies (T16.1): the rules, no database — the forms, the CSV preview and
// the tests import them.
//   A book: title (needed), author, publisher, edition, year, ISBN (10 or 13, dashes dropped),
//   language, category, price (Decimal text), notes. A copy: its accession number (the school's
//   own, or the next running number), shelf, condition, where it came from, when.
//   Accession numbers: letters, digits, - / . ; "101-105" means 101 to 105 (both sides digits).
import { toEnglishDigits } from "@/lib/bangla";
import { parseCsv, toCsv } from "@/lib/csv";
import { parseAmount } from "@/lib/money";

export const BOOK_LANGUAGES = ["bn", "en", "other"] as const;
export const COPY_CONDITIONS = ["NEW", "GOOD", "WORN", "DAMAGED"] as const;
export const COPY_STATUSES = ["AVAILABLE", "ON_LOAN", "LOST", "WITHDRAWN"] as const;
/** What a person may set by hand (ON_LOAN comes from lending). */
export const COPY_HAND_STATUSES = ["AVAILABLE", "LOST", "WITHDRAWN"] as const;
export const COPY_SOURCES = ["PURCHASE", "DONATION", "OTHER"] as const;
export type BookLanguage = (typeof BOOK_LANGUAGES)[number];
export type CopyCondition = (typeof COPY_CONDITIONS)[number];
export type CopyStatus = (typeof COPY_STATUSES)[number];
export type CopySource = (typeof COPY_SOURCES)[number];

export const MAX_COPIES_AT_ONCE = 200;
export const BOOK_IMPORT_MAX_ROWS = 1000;

export type BookInput = {
  title: string; author: string | null; publisher: string | null; edition: string | null; year: number | null;
  isbn: string | null; language: BookLanguage | null; category: string | null; price: string | null; notes: string | null;
};
export type BookField = keyof BookInput;
export type CopySpec = { count: number; accessions: string[] | null; shelf: string | null; condition: CopyCondition; source: CopySource | null; acquiredOn: string | null };
export type CopyField = "count" | "accessions" | "shelf" | "condition" | "source" | "acquiredOn";

const clean = (raw: string | null | undefined) => (raw ?? "").replace(/\s+/g, " ").trim();
const opt = (raw: string | null | undefined, max: number): string | null | undefined => {
  const v = clean(raw);
  if ([...v].length > max) return undefined;
  return v || null;
};
const YMD = /^\d{4}-\d{2}-\d{2}$/;
const realYmd = (s: string) => YMD.test(s) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;

/** "978-984-8815-40-7" → "9789848815407"; 10 or 13 characters (the last of 10 may be X), else null. */
export function normalizeIsbn(raw: string): string | null {
  const s = toEnglishDigits(raw).replace(/[\s-]/g, "").toUpperCase();
  if (/^\d{13}$/.test(s) || /^\d{9}[\dX]$/.test(s)) return s;
  return null;
}

/** The book form (or a CSV line). */
export function parseBook(get: (k: BookField) => string | null): { ok: true; value: BookInput } | { ok: false; error: BookField } {
  const title = clean(get("title"));
  if (!title || [...title].length > 300) return { ok: false, error: "title" };
  const author = opt(get("author"), 200);
  if (author === undefined) return { ok: false, error: "author" };
  const publisher = opt(get("publisher"), 200);
  if (publisher === undefined) return { ok: false, error: "publisher" };
  const edition = opt(get("edition"), 40);
  if (edition === undefined) return { ok: false, error: "edition" };
  const yearText = toEnglishDigits(clean(get("year")));
  let year: number | null = null;
  if (yearText) {
    year = Number(yearText);
    if (!/^\d{4}$/.test(yearText) || year < 1800 || year > 2100) return { ok: false, error: "year" };
  }
  const isbnText = clean(get("isbn"));
  const isbn = isbnText ? normalizeIsbn(isbnText) : null;
  if (isbnText && !isbn) return { ok: false, error: "isbn" };
  const langText = clean(get("language")).toLowerCase();
  const language = !langText ? null : LANGUAGE_WORDS[langText] ?? null;
  if (langText && !language) return { ok: false, error: "language" };
  const category = opt(get("category"), 80);
  if (category === undefined) return { ok: false, error: "category" };
  const price = parseAmount(clean(get("price")));
  if (price === null) return { ok: false, error: "price" };
  const notes = opt(get("notes"), 500);
  if (notes === undefined) return { ok: false, error: "notes" };
  return { ok: true, value: { title, author, publisher, edition, year, isbn, language, category, price: price || null, notes } };
}

const LANGUAGE_WORDS: Record<string, BookLanguage> = {
  bn: "bn", bangla: "bn", bengali: "bn", "বাংলা": "bn",
  en: "en", english: "en", "ইংরেজি": "en", "ইংরেজী": "en",
  other: "other", "অন্য": "other", "অন্যান্য": "other",
};

const ACCESSION = /^[A-Za-z0-9][A-Za-z0-9./-]{0,29}$/;

/** "101-105; B-7, 230" → ["101","102","103","104","105","B-7","230"]; a bad piece → null. At most `max`. */
export function expandAccessions(raw: string, max = MAX_COPIES_AT_ONCE): string[] | null {
  const out: string[] = [];
  for (const piece of toEnglishDigits(raw).split(/[;,\n]/).map((x) => x.trim()).filter(Boolean)) {
    const range = /^(\d{1,9})\s*-\s*(\d{1,9})$/.exec(piece);
    if (range) {
      const [a, b] = [Number(range[1]), Number(range[2])];
      if (b < a || b - a + 1 > max) return null;
      for (let n = a; n <= b; n++) out.push(String(n));
    } else if (ACCESSION.test(piece)) out.push(piece);
    else return null;
    if (out.length > max) return null;
  }
  return out;
}

/** A list with the same number twice, or null. */
export const firstRepeat = (list: readonly string[]) => list.find((x, i) => list.indexOf(x) !== i) ?? null;

/** How many copies, and how they are numbered: given numbers (then their count wins) or the next running ones. */
export function parseCopySpec(get: (k: CopyField) => string | null): { ok: true; value: CopySpec } | { ok: false; error: CopyField | "repeat" } {
  const listText = clean(get("accessions"));
  const accessions = listText ? expandAccessions(listText) : null;
  if (listText && (!accessions || accessions.length === 0)) return { ok: false, error: "accessions" };
  if (accessions && firstRepeat(accessions)) return { ok: false, error: "repeat" };
  const countText = toEnglishDigits(clean(get("count")));
  const count = accessions ? accessions.length : countText ? Number(countText) : 1;
  if (!Number.isInteger(count) || count < 1 || count > MAX_COPIES_AT_ONCE) return { ok: false, error: "count" };
  if (accessions && countText && Number(countText) !== accessions.length) return { ok: false, error: "count" };
  const shelf = opt(get("shelf"), 40);
  if (shelf === undefined) return { ok: false, error: "shelf" };
  const condText = clean(get("condition")).toUpperCase();
  const condition = (condText ? CONDITION_WORDS[condText] ?? CONDITION_WORDS[clean(get("condition"))] : "GOOD") as CopyCondition | undefined;
  if (!condition) return { ok: false, error: "condition" };
  const srcText = clean(get("source"));
  const source = srcText ? SOURCE_WORDS[srcText.toUpperCase()] ?? SOURCE_WORDS[srcText] ?? null : null;
  if (srcText && !source) return { ok: false, error: "source" };
  const acquiredOn = toEnglishDigits(clean(get("acquiredOn")));
  if (acquiredOn && !realYmd(acquiredOn)) return { ok: false, error: "acquiredOn" };
  return { ok: true, value: { count, accessions, shelf, condition, source, acquiredOn: acquiredOn || null } };
}

const CONDITION_WORDS: Record<string, CopyCondition> = {
  NEW: "NEW", GOOD: "GOOD", WORN: "WORN", DAMAGED: "DAMAGED",
  "নতুন": "NEW", "ভালো": "GOOD", "ভাল": "GOOD", "পুরোনো": "WORN", "পুরনো": "WORN", "জীর্ণ": "WORN", "ক্ষতিগ্রস্ত": "DAMAGED", "নষ্ট": "DAMAGED",
};
const SOURCE_WORDS: Record<string, CopySource> = {
  PURCHASE: "PURCHASE", BOUGHT: "PURCHASE", DONATION: "DONATION", GIFT: "DONATION", OTHER: "OTHER",
  "কেনা": "PURCHASE", "ক্রয়": "PURCHASE", "দান": "DONATION", "উপহার": "DONATION", "অন্য": "OTHER", "অন্যান্য": "OTHER",
};

/** Numbers alone, the largest (to move the running number past what a school already uses). */
export const largestNumber = (list: readonly string[]) => list.reduce((m, x) => (/^\d{1,9}$/.test(x) ? Math.max(m, Number(x)) : m), 0);

// ── CSV ─────────────────────────────────────────────────────────────────

type Col = BookField | CopyField;
const HEADERS: Record<string, Col> = {
  title: "title", "book title": "title", "name": "title", "বইয়ের নাম": "title", "নাম": "title", "শিরোনাম": "title",
  author: "author", writer: "author", "লেখক": "author", "লেখকের নাম": "author",
  publisher: "publisher", "প্রকাশক": "publisher", "প্রকাশনী": "publisher",
  edition: "edition", "সংস্করণ": "edition",
  year: "year", "প্রকাশের বছর": "year", "সাল": "year", "বছর": "year",
  isbn: "isbn", "আইএসবিএন": "isbn",
  language: "language", "ভাষা": "language",
  category: "category", subject: "category", "বিষয়": "category", "ধরন": "category", "শ্রেণিবিভাগ": "category",
  price: "price", "দাম": "price", "মূল্য": "price",
  notes: "notes", note: "notes", "মন্তব্য": "notes",
  copies: "count", count: "count", "কপি": "count", "কপির সংখ্যা": "count", "সংখ্যা": "count",
  accession: "accessions", "accession no": "accessions", "accession number": "accessions", accessions: "accessions", "অ্যাকসেশন": "accessions", "অ্যাকসেশন নম্বর": "accessions", "পরিগ্রহণ নম্বর": "accessions",
  shelf: "shelf", rack: "shelf", "তাক": "shelf", "র‍্যাক": "shelf",
  condition: "condition", "অবস্থা": "condition",
  source: "source", "উৎস": "source",
  acquired: "acquiredOn", "acquired on": "acquiredOn", date: "acquiredOn", "সংগ্রহের তারিখ": "acquiredOn", "তারিখ": "acquiredOn",
};

export type BookCsvLine = {
  line: number;
  title: string; author: string; count: string; accessions: string; // as written, for the preview
  book: BookInput | null; copies: CopySpec | null;
  errors: string[]; // message keys; "dupAccession:<no>:<line>"
};
export type ParsedBookCsv = { ok: true; lines: BookCsvLine[] } | { ok: false; error: "empty" | "header" | "tooMany"; missing?: string[] };

export function parseBookCsv(text: string): ParsedBookCsv {
  const rows = parseCsv(text).filter((r) => r.some((c) => c.trim()));
  if (rows.length < 2) return { ok: false, error: "empty" };
  const head = rows[0].map((h) => HEADERS[h.trim().toLowerCase().replace(/\s+/g, " ")] ?? null);
  if (!head.includes("title")) return { ok: false, error: "header", missing: ["title"] };
  if (rows.length - 1 > BOOK_IMPORT_MAX_ROWS) return { ok: false, error: "tooMany" };
  const at = (r: string[], k: Col) => {
    const i = head.indexOf(k);
    return i < 0 ? null : (r[i] ?? "");
  };
  const seen = new Map<string, number>(); // accession → line
  const lines = rows.slice(1).map((r, n): BookCsvLine => {
    const line = n + 2;
    const errors: string[] = [];
    const b = parseBook((k) => at(r, k));
    if (!b.ok) errors.push(b.error);
    const c = parseCopySpec((k) => at(r, k));
    if (!c.ok) errors.push(c.error === "repeat" ? "repeat" : c.error);
    if (c.ok && c.value.accessions) {
      for (const a of c.value.accessions) {
        const earlier = seen.get(a);
        if (earlier) {
          errors.push(`dupAccession:${a}:${earlier}`);
          break;
        }
      }
      if (!errors.length) for (const a of c.value.accessions) seen.set(a, line);
    }
    return {
      line, title: clean(at(r, "title")), author: clean(at(r, "author")), count: clean(at(r, "count")), accessions: clean(at(r, "accessions")),
      book: errors.length || !b.ok ? null : b.value, copies: errors.length || !c.ok ? null : c.value, errors,
    };
  });
  return { ok: true, lines };
}

export const BOOK_SAMPLE_CSV = toCsv([
  ["title", "author", "publisher", "edition", "year", "isbn", "language", "category", "price", "copies", "accession", "shelf", "condition", "source", "acquired"],
  ["পথের পাঁচালী", "বিভূতিভূষণ বন্দ্যোপাধ্যায়", "মিত্র ও ঘোষ", "", "1929", "", "বাংলা", "উপন্যাস", "250", "3", "101-103", "ক-১", "ভালো", "কেনা", "2026-01-15"],
  ["বাংলাদেশের ইতিহাস", "", "", "২য়", "2020", "978-984-8815-40-7", "বাংলা", "ইতিহাস", "320", "2", "", "খ-২", "নতুন", "দান", ""],
  ["Oxford Advanced Learner's Dictionary", "A. S. Hornby", "Oxford", "10th", "2020", "", "English", "Reference", "1800", "1", "", "R-1", "", "", ""],
]);
