// Adding many staff from one CSV file. No database: each line goes through the same rules as the
// one-at-a-time form (StaffInput), so the preview and the save agree; the server then checks
// phone numbers and logins against the school (staff.ts planStaffImport).
//
// One person per line, under a header line (Bangla or English names, any order):
//   name_en,        name_bn,       designation,        phone,        email, joining_date, qualification, index_no, roles
//   Rahima Khatun,  রহিমা খাতুন,    সহকারী শিক্ষক,       01711000001,  ,      2015-01-10,   বিএড,          123456,   শিক্ষক; শ্রেণি শিক্ষক
// roles (optional): makes a login with these roles and a temporary password, shown once after
// saving. Admin isn't given from a file — only on the staff page, one person at a time.
import { toEnglishDigits } from "@/lib/bangla";
import { parseCsv, toCsv } from "@/lib/csv";
import { StaffInput, type StaffRole } from "./staff-schema";

export const STAFF_IMPORT_MAX_ROWS = 300;

type Key = "nameEn" | "nameBn" | "designation" | "phone" | "email" | "joiningDate" | "qualification" | "indexNo" | "roles";
const HEADERS: Record<string, Key> = {
  name_en: "nameEn", "name en": "nameEn", "english name": "nameEn", name: "nameEn", "নাম (ইংরেজি)": "nameEn", "ইংরেজি নাম": "nameEn",
  name_bn: "nameBn", "name bn": "nameBn", "bangla name": "nameBn", "নাম (বাংলা)": "nameBn", "বাংলা নাম": "nameBn", "নাম": "nameBn",
  designation: "designation", post: "designation", "পদবি": "designation", "পদবী": "designation", "পদ": "designation",
  phone: "phone", mobile: "phone", "phone number": "phone", "mobile number": "phone", "মোবাইল": "phone", "ফোন": "phone", "মোবাইল নম্বর": "phone",
  email: "email", "e-mail": "email", "ইমেইল": "email", "ই-মেইল": "email",
  joining_date: "joiningDate", "joining date": "joiningDate", "যোগদানের তারিখ": "joiningDate", "যোগদান": "joiningDate",
  qualification: "qualification", "শিক্ষাগত যোগ্যতা": "qualification", "যোগ্যতা": "qualification",
  index_no: "indexNo", "index no": "indexNo", "mpo index": "indexNo", "ইনডেক্স নম্বর": "indexNo", "ইনডেক্স": "indexNo",
  roles: "roles", role: "roles", login: "roles", "রোল": "roles", "লগইন রোল": "roles",
};
/** Roles a file may give (no ADMIN), in either language. */
const ROLE_WORDS: Record<string, Exclude<StaffRole, "ADMIN">> = {
  teacher: "TEACHER", "শিক্ষক": "TEACHER",
  classteacher: "CLASS_TEACHER", "class_teacher": "CLASS_TEACHER", "শ্রেণিশিক্ষক": "CLASS_TEACHER", "শ্রেণীশিক্ষক": "CLASS_TEACHER",
  officestaff: "OFFICE_STAFF", "office_staff": "OFFICE_STAFF", office: "OFFICE_STAFF", "অফিসস্টাফ": "OFFICE_STAFF", "অফিস": "OFFICE_STAFF",
  accountant: "ACCOUNTANT", "হিসাবরক্ষক": "ACCOUNTANT",
};
const ADMIN_WORDS = new Set(["admin", "অ্যাডমিন", "এডমিন"]);

export type StaffLine = {
  line: number;
  nameEn: string; nameBn: string; designation: string; phone: string; email: string; roles: string; // as written
  input: StaffInput | null;
  loginRoles: StaffRole[]; // empty = no login
  errors: string[];
};
export type ParsedStaffImport = { ok: true; lines: StaffLine[] } | { ok: false; error: "empty" | "header" | "tooMany"; missing?: string[] };

/** 2015-01-10, 10/01/2015 or 10-01-2015 (day first, as written here) → 2015-01-10; anything else as it was. */
export function ymdFrom(s: string) {
  const v = toEnglishDigits(s).trim();
  const dmy = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(v);
  if (dmy) return `${dmy[3]}-${dmy[2].padStart(2, "0")}-${dmy[1].padStart(2, "0")}`;
  return v;
}

export function parseStaffCsv(text: string): ParsedStaffImport {
  const rows = parseCsv(text);
  if (rows.length < 2) return { ok: false, error: "empty" };
  const head = rows[0].map((h) => HEADERS[h.trim().replace(/\s+/g, " ")] ?? HEADERS[h.trim().toLowerCase().replace(/\s+/g, " ")] ?? null);
  const missing = (["nameEn", "designation", "phone"] as const).filter((k) => !head.includes(k));
  if (missing.length) return { ok: false, error: "header", missing };
  if (rows.length - 1 > STAFF_IMPORT_MAX_ROWS) return { ok: false, error: "tooMany" };
  const at = (r: string[], k: Key) => {
    const i = head.indexOf(k);
    return i < 0 ? "" : (r[i] ?? "").replace(/\s+/g, " ").trim();
  };

  const seenPhone = new Map<string, number>();
  const seenEmail = new Map<string, number>();
  const lines = rows.slice(1).map((r, n): StaffLine => {
    const line = n + 2;
    const v = { nameEn: at(r, "nameEn"), nameBn: at(r, "nameBn"), designation: at(r, "designation"), phone: at(r, "phone"), email: at(r, "email"), roles: at(r, "roles") };
    const errors: string[] = [];
    const p = StaffInput.safeParse({ ...v, joiningDate: ymdFrom(at(r, "joiningDate")), qualification: at(r, "qualification"), indexNo: at(r, "indexNo") });
    if (!p.success) for (const i of p.error.issues) if (!errors.includes(i.message)) errors.push(i.message);

    // roles: "শিক্ষক; শ্রেণি শিক্ষক" / "teacher, class teacher"
    const loginRoles: StaffRole[] = [];
    for (const w of v.roles.split(/[;,|/]+/).map((x) => x.toLowerCase().replace(/[\s-]+/g, "")).filter(Boolean)) {
      if (ADMIN_WORDS.has(w)) {
        if (!errors.includes("adminRole")) errors.push("adminRole");
        continue;
      }
      const role = ROLE_WORDS[w];
      if (!role) {
        if (!errors.includes("role")) errors.push("role");
      } else if (!loginRoles.includes(role)) loginRoles.push(role);
    }
    // a class teacher also teaches (as the form suggests)
    if (loginRoles.includes("CLASS_TEACHER") && !loginRoles.includes("TEACHER")) loginRoles.unshift("TEACHER");

    const input = p.success ? p.data : null;
    if (input) {
      const dupPhone = seenPhone.get(input.phone);
      if (dupPhone) errors.push(`dupPhone:${dupPhone}`);
      else seenPhone.set(input.phone, line);
      if (input.email) {
        const dupEmail = seenEmail.get(input.email);
        if (dupEmail) errors.push(`dupEmail:${dupEmail}`);
        else seenEmail.set(input.email, line);
      }
    }
    return { line, ...v, input: errors.length ? null : input, loginRoles, errors };
  });
  return { ok: true, lines };
}

/** The sample file offered for download. */
export const STAFF_SAMPLE_CSV = toCsv([
  ["name_en", "name_bn", "designation", "phone", "email", "joining_date", "qualification", "index_no", "roles"],
  ["Rahima Khatun", "রহিমা খাতুন", "সহকারী শিক্ষক", "01711000001", "", "10/01/2015", "বিএসসি, বিএড", "1234567", "শিক্ষক; শ্রেণি শিক্ষক"],
  ["Karim Uddin", "করিম উদ্দিন", "সহকারী শিক্ষক", "01711000002", "karim@example.com", "2018-03-01", "এমএ", "", "শিক্ষক"],
  ["Salma Begum", "সালমা বেগম", "অফিস সহকারী", "01711000003", "", "", "", "", "অফিস স্টাফ"],
  ["Abdul Malek", "আব্দুল মালেক", "নৈশ প্রহরী", "01711000004", "", "", "", "", ""],
]);
