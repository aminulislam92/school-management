// Adding many subjects from one CSV file (academic setup). No database: the form shows the same
// preview the server will save, and the rules have unit tests.
//
// One subject per line, under a header line (Bangla or English column names, any order):
//   code, name_bn, name_en, paper2_code, religion
//   101,  বাংলা,   Bangla,  102            → a two-paper subject (101 + 102, combined "101+102")
//   109,  গণিত,    Mathematics              → a single subject
//   111,  ইসলাম ও নৈতিক শিক্ষা, Islam and Moral Education, , ইসলাম   → a religion subject
// Each line goes through the same rules as the one-at-a-time form (NewSubjectInput).
import { toEnglishDigits } from "@/lib/bangla";
import { parseCsv, toCsv } from "@/lib/csv";
import { combinedCode, NewSubjectInput, RELIGIONS } from "./subject-schema";

export const IMPORT_MAX_ROWS = 300;

/** Column names people write, in either language, to our keys. */
const HEADERS: Record<string, "code" | "nameBn" | "nameEn" | "code2" | "religion"> = {
  code: "code", "subject code": "code", "code1": "code", "কোড": "code", "বিষয় কোড": "code", "প্রথম পত্র কোড": "code",
  name_bn: "nameBn", "name bn": "nameBn", "name (bangla)": "nameBn", "bangla name": "nameBn", "বাংলা নাম": "nameBn", "নাম (বাংলা)": "nameBn", "বিষয়ের নাম (বাংলা)": "nameBn",
  name_en: "nameEn", "name en": "nameEn", "name (english)": "nameEn", "english name": "nameEn", "ইংরেজি নাম": "nameEn", "নাম (ইংরেজি)": "nameEn", "বিষয়ের নাম (ইংরেজি)": "nameEn",
  paper2_code: "code2", "paper 2 code": "code2", "code2": "code2", "2nd paper code": "code2", "দ্বিতীয় পত্র কোড": "code2", "২য় পত্র কোড": "code2",
  religion: "religion", "ধর্ম": "religion",
};
const RELIGION_WORDS: Record<string, (typeof RELIGIONS)[number]> = {
  islam: "ISLAM", ইসলাম: "ISLAM", hindu: "HINDU", হিন্দু: "HINDU", buddhist: "BUDDHIST", বৌদ্ধ: "BUDDHIST",
  christian: "CHRISTIAN", খ্রিস্টান: "CHRISTIAN", খ্রিষ্টান: "CHRISTIAN", other: "OTHER", অন্যান্য: "OTHER",
};

export type ImportLine = {
  line: number; // in the file (the header is line 1)
  code: string; nameBn: string; nameEn: string; code2: string; religion: string; // as written, for the preview
  input: NewSubjectInput | null;
  errors: string[]; // message keys
};
export type ParsedImport = { ok: true; lines: ImportLine[] } | { ok: false; error: "empty" | "header" | "tooMany"; missing?: string[] };

/** The codes a line will take: the code, or both papers and their combined code. */
export const codesOf = (i: NewSubjectInput) => (i.kind === "SINGLE" ? [i.code] : [i.code1, i.code2, combinedCode([i.code1, i.code2])]);

export function parseSubjectCsv(text: string): ParsedImport {
  const rows = parseCsv(text);
  if (rows.length < 2) return { ok: false, error: "empty" };
  const head = rows[0].map((h) => HEADERS[h.trim().toLowerCase().replace(/\s+/g, " ")] ?? null);
  const missing = (["code", "nameBn", "nameEn"] as const).filter((k) => !head.includes(k));
  if (missing.length) return { ok: false, error: "header", missing };
  if (rows.length - 1 > IMPORT_MAX_ROWS) return { ok: false, error: "tooMany" };
  const at = (r: string[], k: string) => {
    const i = head.indexOf(k as never);
    return i < 0 ? "" : (r[i] ?? "").replace(/\s+/g, " ").trim();
  };

  const seen = new Map<string, number>(); // code → first line using it
  const lines = rows.slice(1).map((r, n): ImportLine => {
    const line = n + 2;
    const v = { code: toEnglishDigits(at(r, "code")), nameBn: at(r, "nameBn"), nameEn: at(r, "nameEn"), code2: toEnglishDigits(at(r, "code2")), religion: at(r, "religion") };
    const errors: string[] = [];
    let religion = "";
    if (v.religion) {
      religion = RELIGION_WORDS[v.religion.toLowerCase()] ?? (RELIGIONS as readonly string[]).find((x) => x === v.religion.toUpperCase()) ?? "";
      if (!religion) errors.push("religion");
    }
    if (v.code2 && v.religion) errors.push("religionTwoPaper"); // as in the form: religion subjects are single
    const p = NewSubjectInput.safeParse(
      v.code2 ? { kind: "TWO_PAPER", nameBn: v.nameBn, nameEn: v.nameEn, code1: v.code, code2: v.code2 } : { kind: "SINGLE", nameBn: v.nameBn, nameEn: v.nameEn, code: v.code, religion },
    );
    if (!p.success) for (const i of p.error.issues) if (!errors.includes(i.message)) errors.push(i.message);
    const input = p.success && errors.length === 0 ? p.data : null;
    if (input) {
      const dup = codesOf(input).find((c) => seen.has(c));
      if (dup) errors.push(`dupInFile:${dup}:${seen.get(dup)}`);
      else for (const c of codesOf(input)) seen.set(c, line);
    }
    return { line, ...v, input: errors.length ? null : input, errors };
  });
  return { ok: true, lines };
}

/** The sample file offered for download: the columns, and a few lines to copy the shape of. */
export const SAMPLE_CSV = toCsv([
  ["code", "name_bn", "name_en", "paper2_code", "religion"],
  ["101", "বাংলা", "Bangla", "102", ""],
  ["107", "ইংরেজি", "English", "108", ""],
  ["109", "গণিত", "Mathematics", "", ""],
  ["111", "ইসলাম ও নৈতিক শিক্ষা", "Islam and Moral Education", "", "ইসলাম"],
  ["112", "হিন্দুধর্ম ও নৈতিক শিক্ষা", "Hinduism and Moral Education", "", "হিন্দু"],
]);
