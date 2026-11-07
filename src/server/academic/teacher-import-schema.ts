// Who teaches what, from one CSV file (academic setup → teachers). No database: the file's
// lines and their own mistakes; which class, section, subject and teacher each one means is
// found on the server (teachers.ts planTeacherImport).
//
// One slot per line, under a header line (Bangla or English names, any order):
//   class,       section, subject_code,  teacher
//   ষষ্ঠ শ্রেণি,  ক,       101,           01711000001      → the subject teacher of 101 (by mobile)
//   ষষ্ঠ শ্রেণি,  ক,       শ্রেণি শিক্ষক,   রহিমা খাতুন        → the class teacher (by name)
// The teacher is a staff member's mobile number (sure) or their name (if only one has it).
// Optional columns: shift and version (when two sections share a name), session (the year;
// empty = the class's current session). A two-paper subject is named by its paper's code.
import { normalizeBdPhone, toEnglishDigits } from "@/lib/bangla";
import { parseCsv, toCsv } from "@/lib/csv";

export const TEACHER_IMPORT_MAX_ROWS = 1000;

type Key = "class" | "section" | "subject" | "teacher" | "shift" | "version" | "session";
const HEADERS: Record<string, Key> = {
  class: "class", "class name": "class", "শ্রেণি": "class", "শ্রেণী": "class", "ক্লাস": "class",
  section: "section", "section name": "section", "সেকশন": "section", "শাখা": "section",
  subject_code: "subject", "subject code": "subject", subject: "subject", code: "subject", "বিষয় কোড": "subject", "বিষয়ের কোড": "subject", "বিষয়": "subject", "কোড": "subject",
  teacher: "teacher", teacher_phone: "teacher", "teacher phone": "teacher", "teacher mobile": "teacher", "teacher name": "teacher", "শিক্ষক": "teacher", "শিক্ষকের মোবাইল": "teacher", "শিক্ষকের নাম": "teacher", "মোবাইল": "teacher",
  shift: "shift", "শিফট": "shift",
  version: "version", medium: "version", "ভার্সন": "version", "মাধ্যম": "version",
  session: "session", year: "session", "শিক্ষাবর্ষ": "session", "সেশন": "session",
};
/** What people write for "the class teacher" in the subject column. */
const CLASS_TEACHER = new Set(["classteacher", "ct", "শ্রেণিশিক্ষক", "শ্রেণীশিক্ষক", "ক্লাসটিচার"]);
const SHIFTS: Record<string, "MORNING" | "DAY"> = { morning: "MORNING", "প্রভাতি": "MORNING", "প্রভাতী": "MORNING", "সকাল": "MORNING", day: "DAY", "দিবা": "DAY", "দিবা শাখা": "DAY" };
const VERSIONS: Record<string, "BANGLA" | "ENGLISH"> = { bangla: "BANGLA", bengali: "BANGLA", "বাংলা": "BANGLA", english: "ENGLISH", "ইংরেজি": "ENGLISH", "ইংলিশ": "ENGLISH" };

export type TeacherLine = {
  line: number;
  className: string; section: string; subject: string; teacher: string; session: string; // as written
  classTeacher: boolean; // the subject column says "class teacher"
  code: string; // the subject code (upper case, English digits); "" for the class teacher
  phone: string | null; // the teacher column is a mobile number
  shift: "MORNING" | "DAY" | null;
  version: "BANGLA" | "ENGLISH" | null;
  errors: string[];
};
export type ParsedTeacherImport = { ok: true; lines: TeacherLine[] } | { ok: false; error: "empty" | "header" | "tooMany"; missing?: string[] };

const squash = (s: string) => s.toLowerCase().replace(/[\s._-]+/g, "");

export function parseTeacherCsv(text: string): ParsedTeacherImport {
  const rows = parseCsv(text);
  if (rows.length < 2) return { ok: false, error: "empty" };
  const head = rows[0].map((h) => HEADERS[h.trim().replace(/\s+/g, " ")] ?? HEADERS[h.trim().toLowerCase().replace(/\s+/g, " ")] ?? null);
  const missing = (["class", "section", "subject", "teacher"] as const).filter((k) => !head.includes(k));
  if (missing.length) return { ok: false, error: "header", missing };
  if (rows.length - 1 > TEACHER_IMPORT_MAX_ROWS) return { ok: false, error: "tooMany" };
  const at = (r: string[], k: Key) => {
    const i = head.indexOf(k);
    return i < 0 ? "" : (r[i] ?? "").replace(/\s+/g, " ").trim();
  };

  return {
    ok: true,
    lines: rows.slice(1).map((r, n): TeacherLine => {
      const errors: string[] = [];
      const v = { className: at(r, "class"), section: at(r, "section"), subject: at(r, "subject"), teacher: at(r, "teacher"), session: toEnglishDigits(at(r, "session")) };
      if (!v.className) errors.push("class");
      if (!v.section) errors.push("section");
      if (!v.subject) errors.push("subject");
      if (!v.teacher) errors.push("teacher");
      const classTeacher = CLASS_TEACHER.has(squash(v.subject));
      const code = classTeacher ? "" : toEnglishDigits(v.subject).toUpperCase().replace(/\s/g, "");
      // a mobile number if it looks like one (digits, +88, dashes); otherwise a name
      const digits = toEnglishDigits(v.teacher).replace(/[\s-]/g, "");
      const phone = /^\+?\d{10,14}$/.test(digits) ? normalizeBdPhone(digits) : null;
      if (/^\+?\d{10,14}$/.test(digits) && !phone) errors.push("phone");
      const shiftText = at(r, "shift");
      const versionText = at(r, "version");
      const shift = shiftText ? (SHIFTS[shiftText.toLowerCase()] ?? null) : null;
      const version = versionText ? (VERSIONS[versionText.toLowerCase()] ?? null) : null;
      if (shiftText && !shift) errors.push("shift");
      if (versionText && !version) errors.push("version");
      return { line: n + 2, ...v, classTeacher, code, phone, shift, version, errors };
    }),
  };
}

/** The sample file: the columns and lines to copy the shape of. */
export const TEACHER_SAMPLE_CSV = toCsv([
  ["class", "section", "subject_code", "teacher", "shift", "version", "session"],
  ["ষষ্ঠ শ্রেণি", "ক", "শ্রেণি শিক্ষক", "01711000001", "", "", ""],
  ["ষষ্ঠ শ্রেণি", "ক", "101", "01711000001", "", "", ""],
  ["ষষ্ঠ শ্রেণি", "ক", "109", "01711000002", "", "", ""],
  ["ষষ্ঠ শ্রেণি", "খ", "109", "01711000002", "দিবা", "", ""],
]);
