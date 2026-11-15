// Students from a list (CSV or Excel): reading the file's text into rows and each cell into the
// value the app keeps. Pure: no database (the names of classes, sections, groups and subjects
// are matched in src/server/students/import.ts). Lenient about what people type (Bangla or
// English words and digits, "15/03/2011" or "2011-03-15", a phone Excel stripped of its 0),
// strict about what it can't be sure of (a birth registration number Excel turned into 2.01E+16).
import { normalizeBdPhone, toEnglishDigits } from "@/lib/bangla";
import { isYmd } from "@/lib/dates";

/** The columns, in the template's order. `required`: the row is refused without it. */
export const IMPORT_COLUMNS = [
  { key: "nameBn", bn: "শিক্ষার্থীর নাম (বাংলা)", en: "Student name (Bangla)", required: true },
  { key: "nameEn", bn: "Name (English)", en: "Name (English)", required: true },
  { key: "class", bn: "শ্রেণি", en: "Class", required: true },
  { key: "section", bn: "শাখা", en: "Section", required: true },
  { key: "roll", bn: "রোল", en: "Roll", required: true },
  { key: "group", bn: "গ্রুপ", en: "Group", required: false }, // required where the class has groups (checked later)
  { key: "fourth", bn: "৪র্থ বিষয়", en: "4th subject", required: false },
  { key: "electives", bn: "ঐচ্ছিক বিষয়", en: "Elective subjects", required: false },
  { key: "dateOfBirth", bn: "জন্ম তারিখ", en: "Date of birth", required: true },
  { key: "gender", bn: "লিঙ্গ", en: "Gender", required: true },
  { key: "religion", bn: "ধর্ম", en: "Religion", required: true },
  { key: "fatherName", bn: "পিতার নাম", en: "Father's name", required: true },
  { key: "motherName", bn: "মাতার নাম", en: "Mother's name", required: true },
  { key: "phone", bn: "অভিভাবকের মোবাইল", en: "Guardian's mobile", required: true },
  { key: "phoneOf", bn: "মোবাইলটা কার", en: "Whose mobile", required: true },
  { key: "otherGuardian", bn: "অন্য অভিভাবকের নাম", en: "Other guardian's name", required: false },
  { key: "otherRelation", bn: "অন্য অভিভাবকের সম্পর্ক", en: "Other guardian's relation", required: false }, // "চাচা"
  { key: "birthRegNo", bn: "জন্ম নিবন্ধন নং", en: "Birth registration no.", required: false },
  { key: "bloodGroup", bn: "রক্তের গ্রুপ", en: "Blood group", required: false },
  { key: "presentAddress", bn: "বর্তমান ঠিকানা", en: "Present address", required: false },
  { key: "permanentAddress", bn: "স্থায়ী ঠিকানা", en: "Permanent address", required: false },
  { key: "admissionDate", bn: "ভর্তির তারিখ", en: "Admission date", required: false },
] as const;
export type ImportKey = (typeof IMPORT_COLUMNS)[number]["key"];
export type ImportRow = { line: number; cells: Partial<Record<ImportKey, string>> };

export const MAX_IMPORT_ROWS = 1000;

// ── The file ───────────────────────────────────────────────────────────

/** CSV text → rows of cells. Quotes ("a, b", "say ""hi""") and line breaks inside quotes; , or ; or tab. */
export function parseCsv(input: string): string[][] {
  const text = input.replace(/^﻿/, "");
  const firstLine = text.split(/\r?\n/, 1)[0] ?? "";
  const counts = [",", ";", "\t"].map((d) => [d, firstLine.split(d).length] as const);
  const sep = counts.reduce((a, b) => (b[1] > a[1] ? b : a))[0];
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"' && cell === "") quoted = true;
    else if (c === sep) {
      row.push(cell);
      cell = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += c;
  }
  if (cell !== "" || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

const headerKey = (s: string) => toEnglishDigits(s).replace(/[*\s().'’_-]/g, "").toLowerCase();
const HEADERS = new Map<string, ImportKey>(IMPORT_COLUMNS.flatMap((c) => [[headerKey(c.bn), c.key] as const, [headerKey(c.en), c.key] as const]));

export type SheetResult = { ok: true; rows: ImportRow[] } | { ok: false; error: "empty" | "noHeader" | "tooMany"; missing?: string[] };

/**
 * Rows of cells (the first non-empty one is the header) → rows by column. Columns are found by
 * their name, in any order; unknown columns are ignored. Blank lines are skipped. `line` is the
 * row's number in the file, as the school sees it in Excel.
 */
export function readSheet(cells: string[][]): SheetResult {
  const start = cells.findIndex((r) => r.some((c) => c.trim() !== ""));
  if (start < 0) return { ok: false, error: "empty" };
  const header = cells[start].map((h) => HEADERS.get(headerKey(h)) ?? null);
  const missing = IMPORT_COLUMNS.filter((c) => c.required && !header.includes(c.key)).map((c) => c.bn);
  if (missing.length) return { ok: false, error: "noHeader", missing };
  const rows: ImportRow[] = [];
  for (let i = start + 1; i < cells.length; i++) {
    const r = cells[i];
    if (!r.some((c) => c.trim() !== "")) continue;
    const row: ImportRow = { line: i + 1, cells: {} };
    header.forEach((key, j) => {
      if (key) row.cells[key] = (r[j] ?? "").replace(/\s+/g, " ").trim();
    });
    rows.push(row);
  }
  if (rows.length === 0) return { ok: false, error: "empty" };
  if (rows.length > MAX_IMPORT_ROWS) return { ok: false, error: "tooMany" };
  return { ok: true, rows };
}

// ── One cell ───────────────────────────────────────────────────────────

/** For matching names: digits in English, no spaces, dots or case; "শ্রেণি"/"Class" left out. */
export const looseName = (s: string) =>
  toEnglishDigits(s.normalize("NFC"))
    .toLowerCase()
    .replace(/শ্রেণী|শ্রেণি|class|group|বিভাগ|গ্রুপ/g, "")
    .replace(/[\s.,'’()-]/g, "");

const pick = <T extends string>(value: string, table: Record<string, T>): T | null => {
  const want = looseName(value);
  for (const [k, v] of Object.entries(table)) if (looseName(k) === want) return v; // keys compared the same way (ে + য় spelled two ways)
  return null;
};

export const readGender = (v: string) =>
  pick(v, { ছেলে: "MALE", পুরুষ: "MALE", ছাত্র: "MALE", male: "MALE", m: "MALE", boy: "MALE", মেয়ে: "FEMALE", মহিলা: "FEMALE", ছাত্রী: "FEMALE", female: "FEMALE", f: "FEMALE", girl: "FEMALE", অন্যান্য: "OTHER", other: "OTHER" } as const);

export const readReligion = (v: string) =>
  pick(v, {
    ইসলাম: "ISLAM", মুসলিম: "ISLAM", মুসলমান: "ISLAM", islam: "ISLAM", muslim: "ISLAM",
    হিন্দু: "HINDU", সনাতন: "HINDU", hindu: "HINDU", বৌদ্ধ: "BUDDHIST", buddhist: "BUDDHIST", buddhism: "BUDDHIST",
    খ্রিস্টান: "CHRISTIAN", খ্রিষ্টান: "CHRISTIAN", খৃষ্টান: "CHRISTIAN", christian: "CHRISTIAN", অন্যান্য: "OTHER", other: "OTHER",
  } as const);

export const readRelation = (v: string) =>
  pick(v, { পিতা: "FATHER", বাবা: "FATHER", আব্বা: "FATHER", father: "FATHER", মাতা: "MOTHER", মা: "MOTHER", আম্মা: "MOTHER", mother: "MOTHER", অন্য: "OTHER", অন্যান্য: "OTHER", other: "OTHER", guardian: "OTHER" } as const);

/** "B+", "b pos", "বি+" → "B_POS"; "" → null; anything else → undefined (wrong). */
export function readBloodGroup(v: string): string | null | undefined {
  const s = toEnglishDigits(v).toUpperCase().replace(/\s+/g, "").replace(/−|–/g, "-").replace(/^এবি/, "AB").replace(/^এ/, "A").replace(/^বি/, "B").replace(/^ও/, "O");
  if (!s) return null;
  const m = /^(AB|A|B|O)(\+|-|POS|NEG|POSITIVE|NEGATIVE|VE\+|VE-)$/.exec(s);
  if (!m) return undefined;
  return `${m[1]}_${m[2].startsWith("+") || m[2].startsWith("POS") || m[2] === "VE+" ? "POS" : "NEG"}`;
}

/**
 * A date as people type it → "YYYY-MM-DD", or null. Day first (15/03/2011, 15-3-2011, 15.03.2011),
 * or 2011-03-15; an obvious month/day (3/15/2011, from an English Excel) is turned round; Excel's
 * day number (40198) too.
 */
export function readDate(v: string): string | null {
  const s = toEnglishDigits(v).trim();
  if (/^\d{5}$/.test(s) && +s > 20000 && +s < 60000) {
    // Excel's own day number (a date pasted into a text column): days since 1899-12-30
    return new Date(Date.UTC(1899, 11, 30) + +s * 86_400_000).toISOString().slice(0, 10);
  }
  let y: number, m: number, d: number;
  const iso = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(s);
  const dmy = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(s);
  if (iso) [y, m, d] = [+iso[1], +iso[2], +iso[3]];
  else if (dmy) {
    [d, m, y] = [+dmy[1], +dmy[2], +dmy[3]];
    if (m > 12 && d <= 12) [d, m] = [m, d];
  } else return null;
  const ymd = `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  return isYmd(ymd) ? ymd : null;
}

/** A mobile number; Excel drops the 0 of 01712345678 → 1712345678, which is put back. */
export function readPhone(v: string): string | null {
  const digits = toEnglishDigits(v).replace(/[^0-9]/g, "");
  return normalizeBdPhone(/^1[3-9]\d{8}$/.test(digits) ? `0${digits}` : v);
}

/** A number Excel showed in its short form ("2.01101E+16") lost its last digits for good. */
export const excelMangled = (v: string) => /^\d+(\.\d+)?e\+?\d+$/i.test(toEnglishDigits(v).replace(/\s/g, ""));

/** "126, 138" / "উচ্চতর গণিত; জীববিজ্ঞান" → the parts. */
export const splitList = (v: string) => v.split(/[,;/|،]+/).map((x) => x.trim()).filter(Boolean);
