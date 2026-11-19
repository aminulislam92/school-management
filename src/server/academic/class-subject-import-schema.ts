// Putting many subjects into classes from one CSV file (academic setup → class subjects). No
// database: the file's lines are read and their own mistakes found here; which class, group and
// subject each name means is found on the server (class-subjects.ts planClassSubjectImport).
//
// One subject of one class per line, under a header line (Bangla or English names, any order):
//   class,      subject_code, group,   type,  written_full, written_pass, mcq_full, mcq_pass, practical_full, practical_pass
//   ষষ্ঠ শ্রেণি, 109,          ,        ,      70,           ,             30,       ,         ,
//   নবম শ্রেণি,  136,          বিজ্ঞান,  ,      50,           ,             25,       ,         25,
// Empty group = all students (all groups); empty type = compulsory (religion subjects: religion);
// type "বাছাই" = an elective (one may be the 4th), "চতুর্থ" = an elective that can only be the 4th;
// empty pass marks = 33% of the full marks (as in the form). A two-paper subject is named by
// either paper's code or "101+102" and goes in with both papers, as in the form.
import { toEnglishDigits } from "@/lib/bangla";
import { parseCsv, toCsv } from "@/lib/csv";
import { checkSplit, PARTS, withPass, type MarksSplit } from "@/server/services/marks-split";
import { SUBJECT_TYPES } from "./class-subject-schema";

export const CS_IMPORT_MAX_ROWS = 500;

type Key = "class" | "code" | "group" | "type" | "writtenFull" | "writtenPass" | "mcqFull" | "mcqPass" | "practicalFull" | "practicalPass";
const HEADERS: Record<string, Key> = {
  class: "class", "class name": "class", "শ্রেণি": "class", "ক্লাস": "class",
  subject_code: "code", "subject code": "code", code: "code", subject: "code", "বিষয় কোড": "code", "বিষয়ের কোড": "code", "কোড": "code",
  group: "group", "বিভাগ": "group", "গ্রুপ": "group",
  type: "type", "ধরন": "type",
  written_full: "writtenFull", "written full": "writtenFull", "লিখিত পূর্ণমান": "writtenFull", "সৃজনশীল পূর্ণমান": "writtenFull",
  written_pass: "writtenPass", "written pass": "writtenPass", "লিখিত পাস": "writtenPass", "সৃজনশীল পাস": "writtenPass",
  mcq_full: "mcqFull", "mcq full": "mcqFull", "এমসিকিউ পূর্ণমান": "mcqFull", "MCQ পূর্ণমান": "mcqFull",
  mcq_pass: "mcqPass", "mcq pass": "mcqPass", "এমসিকিউ পাস": "mcqPass", "MCQ পাস": "mcqPass",
  practical_full: "practicalFull", "practical full": "practicalFull", "ব্যবহারিক পূর্ণমান": "practicalFull",
  practical_pass: "practicalPass", "practical pass": "practicalPass", "ব্যবহারিক পাস": "practicalPass",
};
const TYPE_WORDS: Record<string, (typeof SUBJECT_TYPES)[number]> = {
  compulsory: "COMPULSORY", "আবশ্যিক": "COMPULSORY", "বাধ্যতামূলক": "COMPULSORY",
  optional: "OPTIONAL", elective: "OPTIONAL", "ঐচ্ছিক": "OPTIONAL", "বাছাই": "OPTIONAL", "বাছাইযোগ্য": "OPTIONAL",
  religion: "RELIGION", "ধর্ম": "RELIGION",
};
/** An elective that can only be the 4th subject (Agriculture, Home Science). */
const FOURTH_WORDS = new Set(["4th", "fourth", "4th only", "fourth only", "চতুর্থ", "৪র্থ", "চতুর্থ বিষয়", "৪র্থ বিষয়", "শুধু ৪র্থ", "শুধু চতুর্থ"]);

export type CsLine = {
  line: number;
  className: string; code: string; group: string; typeText: string; // as written (the preview)
  type: (typeof SUBJECT_TYPES)[number] | null; // null = decided by the subject
  fourthOnly: boolean; // "চতুর্থ" in the type column: an elective that can only be the 4th
  split: MarksSplit | null;
  errors: string[];
};
export type ParsedCsImport = { ok: true; lines: CsLine[] } | { ok: false; error: "empty" | "header" | "tooMany" | "subjectsFile"; missing?: string[] };

/** Names are compared without case, spaces or the "শ্রেণি"/"Class" words people add or leave out. */
export const looseName = (s: string) =>
  toEnglishDigits(s).toLowerCase().replace(/শ্রেণি|শ্রেণী|class/g, "").replace(/[\s._-]+/g, "");

export function parseClassSubjectCsv(text: string): ParsedCsImport {
  const rows = parseCsv(text);
  if (rows.length < 2) return { ok: false, error: "empty" };
  const head = rows[0].map((h) => HEADERS[h.trim().replace(/\s+/g, " ")] ?? HEADERS[h.trim().toLowerCase().replace(/\s+/g, " ")] ?? null);
  const missing = (["class", "code"] as const).filter((k) => !head.includes(k));
  if (!PARTS.some((p) => head.includes(`${p}Full`))) missing.push("writtenFull" as never);
  // the subjects file (code, name_bn, name_en …) given here by mistake: say where it goes
  const raw = rows[0].map((h) => h.trim().toLowerCase().replace(/\s+/g, " "));
  if (missing.length && raw.some((h) => ["name_bn", "name bn", "বাংলা নাম"].includes(h)) && raw.some((h) => ["name_en", "name en", "ইংরেজি নাম"].includes(h))) {
    return { ok: false, error: "subjectsFile" };
  }
  if (missing.length) return { ok: false, error: "header", missing };
  if (rows.length - 1 > CS_IMPORT_MAX_ROWS) return { ok: false, error: "tooMany" };
  const at = (r: string[], k: Key) => {
    const i = head.indexOf(k);
    return i < 0 ? "" : (r[i] ?? "").replace(/\s+/g, " ").trim();
  };

  return {
    ok: true,
    lines: rows.slice(1).map((r, n): CsLine => {
      const errors: string[] = [];
      const className = at(r, "class");
      const code = toEnglishDigits(at(r, "code")).toUpperCase().replace(/\s/g, "");
      const typeText = at(r, "type");
      if (!className) errors.push("class");
      if (!code) errors.push("code");
      let type: CsLine["type"] = null;
      const fourthOnly = FOURTH_WORDS.has(typeText.toLowerCase());
      if (fourthOnly) type = "OPTIONAL";
      else if (typeText) {
        type = TYPE_WORDS[typeText.toLowerCase()] ?? (SUBJECT_TYPES as readonly string[]).find((x) => x === typeText.toUpperCase()) as CsLine["type"] ?? null;
        if (!type) errors.push("type");
      }
      // marks: whole numbers 0–200; an empty full is 0, an empty pass is 33% of its full
      const num = (k: Key) => {
        const v = toEnglishDigits(at(r, k));
        if (v === "") return null;
        if (!/^\d{1,3}$/.test(v) || Number(v) > 200) {
          if (!errors.includes("marks")) errors.push("marks");
          return null;
        }
        return Number(v);
      };
      const full = { writtenFull: num("writtenFull") ?? 0, mcqFull: num("mcqFull") ?? 0, practicalFull: num("practicalFull") ?? 0 };
      const split = withPass(full, { writtenPass: num("writtenPass"), mcqPass: num("mcqPass"), practicalPass: num("practicalPass") });
      if (!errors.includes("marks")) {
        const wrong = checkSplit(split);
        if (wrong) errors.push(wrong.part ? `${wrong.error}:${wrong.part}` : wrong.error);
      }
      return { line: n + 2, className, code, group: at(r, "group"), typeText, type, fourthOnly, split: errors.length ? null : split, errors };
    }),
  };
}

/** The sample file: the columns, and lines to copy the shape of (the demo school's classes). */
export const CS_SAMPLE_CSV = toCsv([
  ["class", "subject_code", "group", "type", "written_full", "written_pass", "mcq_full", "mcq_pass", "practical_full", "practical_pass"],
  ["ষষ্ঠ শ্রেণি", "101", "", "", "70", "", "30", "", "", ""],
  ["ষষ্ঠ শ্রেণি", "109", "", "", "70", "", "30", "", "", ""],
  ["ষষ্ঠ শ্রেণি", "111", "", "ধর্ম", "70", "", "30", "", "", ""],
  ["নবম শ্রেণি", "136", "বিজ্ঞান", "", "50", "", "25", "", "25", ""],
  ["নবম শ্রেণি", "126", "বিজ্ঞান", "বাছাই", "50", "", "25", "", "25", ""],
  ["নবম শ্রেণি", "138", "বিজ্ঞান", "বাছাই", "50", "", "25", "", "25", ""],
  ["নবম শ্রেণি", "134", "", "চতুর্থ", "50", "", "25", "", "25", ""],
]);
