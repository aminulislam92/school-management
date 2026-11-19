// Adding many subjects from one CSV file (academic setup). No database: the form shows the same
// preview the server will save, and the rules have unit tests.
//
// One subject per line, under a header line (Bangla or English column names, any order):
//   code, name_bn, name_en, paper2_code, religion, stage
//   101,  বাংলা,   Bangla,  102,       ,         মাধ্যমিক  → a two-paper subject (101 + 102, combined "101+102")
//   109,  গণিত,    Mathematics,  ,     ,         মাধ্যমিক  → a single subject, for classes 6–10
//   109,  অর্থনীতি, Economics, 110,  ,         উচ্চ মাধ্যমিক → the same code in another stage
//   111,  ইসলাম ও নৈতিক শিক্ষা, Islam and Moral Education, , ইসলাম   → a religion subject
// The stage column may be left out or empty: the subject is then for every class (ALL).
// Each line goes through the same rules as the one-at-a-time form (NewSubjectInput).
import { toEnglishDigits } from "@/lib/bangla";
import { parseCsv, toCsv } from "@/lib/csv";
import { combinedCode, NewSubjectInput, RELIGIONS, stagesOverlap, SUBJECT_STAGES, type SubjectStage } from "./subject-schema";

export const IMPORT_MAX_ROWS = 300;

/** Column names people write, in either language, to our keys. */
const HEADERS: Record<string, "code" | "nameBn" | "nameEn" | "code2" | "religion" | "stage"> = {
  code: "code", "subject code": "code", "code1": "code", "কোড": "code", "বিষয় কোড": "code", "প্রথম পত্র কোড": "code",
  name_bn: "nameBn", "name bn": "nameBn", "name (bangla)": "nameBn", "bangla name": "nameBn", "বাংলা নাম": "nameBn", "নাম (বাংলা)": "nameBn", "বিষয়ের নাম (বাংলা)": "nameBn",
  name_en: "nameEn", "name en": "nameEn", "name (english)": "nameEn", "english name": "nameEn", "ইংরেজি নাম": "nameEn", "নাম (ইংরেজি)": "nameEn", "বিষয়ের নাম (ইংরেজি)": "nameEn",
  paper2_code: "code2", "paper 2 code": "code2", "code2": "code2", "2nd paper code": "code2", "দ্বিতীয় পত্র কোড": "code2", "২য় পত্র কোড": "code2",
  religion: "religion", "ধর্ম": "religion",
  stage: "stage", level: "stage", "স্তর": "stage", "শিক্ষাস্তর": "stage",
};
/** What people write for a stage; empty = every class. */
const STAGE_WORDS: Record<string, SubjectStage> = {
  "": "ALL", all: "ALL", "সব": "ALL", "সব স্তর": "ALL", "সকল": "ALL",
  "pre-primary": "PRE_PRIMARY", "pre primary": "PRE_PRIMARY", preprimary: "PRE_PRIMARY", "প্রাক-প্রাথমিক": "PRE_PRIMARY", "প্রাক প্রাথমিক": "PRE_PRIMARY",
  primary: "PRIMARY", "প্রাথমিক": "PRIMARY",
  secondary: "SECONDARY", "মাধ্যমিক": "SECONDARY", ssc: "SECONDARY",
  "higher secondary": "HIGHER_SECONDARY", "higher-secondary": "HIGHER_SECONDARY", "উচ্চ মাধ্যমিক": "HIGHER_SECONDARY", "উচ্চমাধ্যমিক": "HIGHER_SECONDARY", hsc: "HIGHER_SECONDARY",
};
const stageOf = (text: string): SubjectStage | null =>
  STAGE_WORDS[text.trim().toLowerCase().replace(/\s+/g, " ")] ?? (SUBJECT_STAGES as readonly string[]).find((x) => x === text.trim().toUpperCase()) as SubjectStage ?? null;
const RELIGION_WORDS: Record<string, (typeof RELIGIONS)[number]> = {
  islam: "ISLAM", ইসলাম: "ISLAM", hindu: "HINDU", হিন্দু: "HINDU", buddhist: "BUDDHIST", বৌদ্ধ: "BUDDHIST",
  christian: "CHRISTIAN", খ্রিস্টান: "CHRISTIAN", খ্রিষ্টান: "CHRISTIAN", other: "OTHER", অন্যান্য: "OTHER",
};

export type ImportLine = {
  line: number; // in the file (the header is line 1)
  code: string; nameBn: string; nameEn: string; code2: string; religion: string; stage: string; // as written, for the preview
  input: NewSubjectInput | null;
  errors: string[]; // message keys
};
export type ParsedImport = { ok: true; lines: ImportLine[] } | { ok: false; error: "empty" | "header" | "tooMany" | "classSubjectsFile"; missing?: string[] };

/** The codes a line will take: the code, or both papers and their combined code. */
export const codesOf = (i: NewSubjectInput) => (i.kind === "SINGLE" ? [i.code] : [i.code1, i.code2, combinedCode([i.code1, i.code2])]);

export function parseSubjectCsv(text: string): ParsedImport {
  const rows = parseCsv(text);
  if (rows.length < 2) return { ok: false, error: "empty" };
  const head = rows[0].map((h) => HEADERS[h.trim().toLowerCase().replace(/\s+/g, " ")] ?? null);
  const missing = (["code", "nameBn", "nameEn"] as const).filter((k) => !head.includes(k));
  // the other importer's file (class, subject_code …) given here by mistake: say where it goes
  const raw = rows[0].map((h) => h.trim().toLowerCase().replace(/\s+/g, " "));
  if (missing.length && raw.some((h) => ["class", "শ্রেণি", "ক্লাস"].includes(h)) && raw.some((h) => ["subject_code", "subject code", "বিষয় কোড", "বিষয়ের কোড"].includes(h))) {
    return { ok: false, error: "classSubjectsFile" };
  }
  if (missing.length) return { ok: false, error: "header", missing };
  if (rows.length - 1 > IMPORT_MAX_ROWS) return { ok: false, error: "tooMany" };
  const at = (r: string[], k: string) => {
    const i = head.indexOf(k as never);
    return i < 0 ? "" : (r[i] ?? "").replace(/\s+/g, " ").trim();
  };

  const seen = new Map<string, { line: number; stage: SubjectStage }[]>(); // code → the lines (and stages) using it
  const lines = rows.slice(1).map((r, n): ImportLine => {
    const line = n + 2;
    const v = { code: toEnglishDigits(at(r, "code")), nameBn: at(r, "nameBn"), nameEn: at(r, "nameEn"), code2: toEnglishDigits(at(r, "code2")), religion: at(r, "religion"), stage: at(r, "stage") };
    const errors: string[] = [];
    const stage = stageOf(v.stage);
    if (!stage) errors.push("stage");
    let religion = "";
    if (v.religion) {
      religion = RELIGION_WORDS[v.religion.toLowerCase()] ?? (RELIGIONS as readonly string[]).find((x) => x === v.religion.toUpperCase()) ?? "";
      if (!religion) errors.push("religion");
    }
    if (v.code2 && v.religion) errors.push("religionTwoPaper"); // as in the form: religion subjects are single
    const p = NewSubjectInput.safeParse(
      v.code2
        ? { kind: "TWO_PAPER", nameBn: v.nameBn, nameEn: v.nameEn, code1: v.code, code2: v.code2, stage: stage ?? "ALL" }
        : { kind: "SINGLE", nameBn: v.nameBn, nameEn: v.nameEn, code: v.code, religion, stage: stage ?? "ALL" },
    );
    if (!p.success) for (const i of p.error.issues) if (!errors.includes(i.message)) errors.push(i.message);
    const input = p.success && errors.length === 0 ? p.data : null;
    if (input) {
      // the same code twice is fine in two different stages (SSC 109, HSC 109), not otherwise
      const hit = codesOf(input).map((c) => ({ c, earlier: seen.get(c)?.find((e) => stagesOverlap(e.stage, input.stage)) })).find((x) => x.earlier);
      if (hit) errors.push(`dupInFile:${hit.c}:${hit.earlier!.line}`);
      else for (const c of codesOf(input)) seen.set(c, [...(seen.get(c) ?? []), { line, stage: input.stage }]);
    }
    return { line, ...v, input: errors.length ? null : input, errors };
  });
  return { ok: true, lines };
}

/** The sample file offered for download: the columns, and a few lines to copy the shape of. */
export const SAMPLE_CSV = toCsv([
  ["code", "name_bn", "name_en", "paper2_code", "religion", "stage"],
  ["101", "বাংলা", "Bangla", "102", "", "মাধ্যমিক"],
  ["107", "ইংরেজি", "English", "108", "", "মাধ্যমিক"],
  ["109", "গণিত", "Mathematics", "", "", "মাধ্যমিক"],
  ["111", "ইসলাম ও নৈতিক শিক্ষা", "Islam and Moral Education", "", "ইসলাম", "মাধ্যমিক"],
  ["112", "হিন্দুধর্ম ও নৈতিক শিক্ষা", "Hinduism and Moral Education", "", "হিন্দু", "মাধ্যমিক"],
  ["109", "অর্থনীতি", "Economics", "110", "", "উচ্চ মাধ্যমিক"],
]);
