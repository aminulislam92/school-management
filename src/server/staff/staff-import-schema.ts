// Adding many staff from one CSV file. No database: each line goes through the same rules as the
// one-at-a-time form (StaffInput), so the preview and the save agree; the server then checks
// phone numbers and logins against the school (staff.ts planStaffImport).
//
// One person per line, under a header line (Bangla or English names, any order):
//   name_en,        name_bn,       designation,        phone,        email, joining_date, qualification, index_no, roles
//   Rahima Khatun,  রহিমা খাতুন,    সহকারী শিক্ষক,       01711000001,  ,      2015-01-10,   বিএড,          123456,   শিক্ষক; শ্রেণি শিক্ষক
// roles (optional): makes a login with these roles and a temporary password, shown once after
// saving. Admin isn't given from a file — only on the staff page, one person at a time.
// T11.6, the profile (all optional): father_name, mother_name, date_of_birth, gender (পুরুষ/মহিলা),
// blood_group (B+), employment_type (স্থায়ী/অস্থায়ী/খণ্ডকালীন/অতিথি), first_joining_date, and for
// teachers mpo_date, ntrca_reg_no, ntrca_year — the profile form's rules (dates against each other).
// No NID, TIN or bank account from a file: those are typed on the profile.
import { toEnglishDigits } from "@/lib/bangla";
import { parseCsv, toCsv } from "@/lib/csv";
import { toDhakaYmd } from "@/lib/dates";
import { dateProblems, JobInput, PersonalInput } from "./profile-schema";
import { StaffInput, type StaffRole } from "./staff-schema";

export const STAFF_IMPORT_MAX_ROWS = 300;

type Key = "nameEn" | "nameBn" | "designation" | "phone" | "email" | "joiningDate" | "qualification" | "indexNo" | "roles" | ProfileKey;
type ProfileKey = "fatherName" | "motherName" | "dateOfBirth" | "gender" | "bloodGroup" | "employmentType" | "firstJoiningDate" | "mpoDate" | "ntrcaRegNo" | "ntrcaYear";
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
  father_name: "fatherName", "father's name": "fatherName", father: "fatherName", "পিতার নাম": "fatherName",
  mother_name: "motherName", "mother's name": "motherName", mother: "motherName", "মাতার নাম": "motherName",
  date_of_birth: "dateOfBirth", "date of birth": "dateOfBirth", dob: "dateOfBirth", birth_date: "dateOfBirth", "জন্মতারিখ": "dateOfBirth", "জন্ম তারিখ": "dateOfBirth",
  gender: "gender", sex: "gender", "লিঙ্গ": "gender",
  blood_group: "bloodGroup", "blood group": "bloodGroup", blood: "bloodGroup", "রক্তের গ্রুপ": "bloodGroup",
  employment_type: "employmentType", "employment type": "employmentType", "চাকরির ধরন": "employmentType",
  first_joining_date: "firstJoiningDate", "first joining date": "firstJoiningDate", "প্রথম যোগদান": "firstJoiningDate", "চাকরিতে প্রথম যোগদান": "firstJoiningDate",
  mpo_date: "mpoDate", "mpo date": "mpoDate", "এমপিওভুক্তির তারিখ": "mpoDate", "এমপিও": "mpoDate",
  ntrca_reg_no: "ntrcaRegNo", "ntrca reg no": "ntrcaRegNo", ntrca: "ntrcaRegNo", "এনটিআরসিএ নিবন্ধন": "ntrcaRegNo", "নিবন্ধন নম্বর": "ntrcaRegNo",
  ntrca_year: "ntrcaYear", "ntrca year": "ntrcaYear", "নিবন্ধনের বছর": "ntrcaYear",
};
const word = (s: string) => s.toLowerCase().replace(/[\s._-]+/g, "");
const GENDER_WORDS: Record<string, string> = { male: "MALE", m: "MALE", "পুরুষ": "MALE", female: "FEMALE", f: "FEMALE", "মহিলা": "FEMALE", "নারী": "FEMALE", other: "OTHER", "অন্যান্য": "OTHER" };
const EMPLOYMENT_WORDS: Record<string, string> = {
  permanent: "PERMANENT", "স্থায়ী": "PERMANENT", temporary: "TEMPORARY", "অস্থায়ী": "TEMPORARY",
  parttime: "PART_TIME", "খণ্ডকালীন": "PART_TIME", guest: "GUEST", "অতিথি": "GUEST", "অতিথিশিক্ষক": "GUEST",
};
/** "B+", "b pos", "বি+" → B_POS; anything else as written (the form's rule then refuses it). */
function bloodFrom(s: string) {
  const v = s.toUpperCase().replace(/\s+/g, "").replace("এবি", "AB").replace("এ", "A").replace("বি", "B").replace("ও", "O").replace("−", "-").replace("POSITIVE", "+").replace("NEGATIVE", "-").replace("POS", "+").replace("NEG", "-");
  const m = /^(AB|A|B|O)([+-])$/.exec(v);
  return m ? `${m[1]}_${m[2] === "+" ? "POS" : "NEG"}` : s;
}
/** What a line gives the profile (only what is written); null: nothing. */
export type StaffCsvProfile = Pick<PersonalInput, "fatherName" | "motherName" | "dateOfBirth" | "gender" | "bloodGroup"> & Pick<JobInput, "employmentType" | "firstJoiningDate" | "mpo" | "mpoDate" | "ntrcaRegNo" | "ntrcaYear">;
const PersonalPart = PersonalInput.pick({ fatherName: true, motherName: true, dateOfBirth: true, gender: true, bloodGroup: true });
const JobPart = JobInput.pick({ employmentType: true, firstJoiningDate: true, mpo: true, mpoDate: true, ntrcaRegNo: true, ntrcaYear: true });
/** Roles a file may give (no ADMIN), in either language. */
const ROLE_WORDS: Record<string, Exclude<StaffRole, "ADMIN">> = {
  teacher: "TEACHER", "শিক্ষক": "TEACHER",
  classteacher: "CLASS_TEACHER", "class_teacher": "CLASS_TEACHER", "শ্রেণিশিক্ষক": "CLASS_TEACHER", "শ্রেণীশিক্ষক": "CLASS_TEACHER",
  officestaff: "OFFICE_STAFF", "office_staff": "OFFICE_STAFF", office: "OFFICE_STAFF", "অফিসস্টাফ": "OFFICE_STAFF", "অফিস": "OFFICE_STAFF",
  accountant: "ACCOUNTANT", "হিসাবরক্ষক": "ACCOUNTANT",
  librarian: "LIBRARIAN", "লাইব্রেরিয়ান": "LIBRARIAN", "গ্রন্থাগারিক": "LIBRARIAN", // T16.0
};
const ADMIN_WORDS = new Set(["admin", "অ্যাডমিন", "এডমিন"]);

export type StaffLine = {
  line: number;
  nameEn: string; nameBn: string; designation: string; phone: string; email: string; roles: string; // as written
  input: StaffInput | null;
  profile: StaffCsvProfile | null;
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

export function parseStaffCsv(text: string, today = toDhakaYmd(new Date())): ParsedStaffImport {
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

    // the profile (T11.6): "profile:<field>.<why>" for each problem
    let profile: StaffCsvProfile | null = null;
    const pf = (k: ProfileKey) => at(r, k);
    if ((["fatherName", "motherName", "dateOfBirth", "gender", "bloodGroup", "employmentType", "firstJoiningDate", "mpoDate", "ntrcaRegNo", "ntrcaYear"] as const).some((k) => pf(k))) {
      const personal = PersonalPart.safeParse({
        fatherName: pf("fatherName"), motherName: pf("motherName"), dateOfBirth: ymdFrom(pf("dateOfBirth")),
        gender: GENDER_WORDS[word(pf("gender"))] ?? pf("gender"), bloodGroup: pf("bloodGroup") ? bloodFrom(pf("bloodGroup")) : "",
      });
      const job = JobPart.safeParse({
        employmentType: EMPLOYMENT_WORDS[word(pf("employmentType"))] ?? pf("employmentType"), firstJoiningDate: ymdFrom(pf("firstJoiningDate")),
        mpo: !!pf("mpoDate"), mpoDate: ymdFrom(pf("mpoDate")), ntrcaRegNo: pf("ntrcaRegNo"), ntrcaYear: pf("ntrcaYear"),
      });
      const bad = [...(personal.success ? [] : personal.error.issues), ...(job.success ? [] : job.error.issues)].map((i) => `profile:${String(i.path[0])}.${i.message}`);
      if (personal.success && job.success) {
        const dates = dateProblems({ ...personal.data, ...job.data, joiningDate: p.success ? p.data.joiningDate : null, retirementDate: null }, today);
        for (const [k, why] of Object.entries(dates)) bad.push(`profile:${k}.${why}`);
        if (!bad.length) profile = { ...personal.data, ...job.data };
      }
      for (const b of bad) if (!errors.includes(b)) errors.push(b);
    }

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
    return { line, ...v, input: errors.length ? null : input, profile: errors.length ? null : profile, loginRoles, errors };
  });
  return { ok: true, lines };
}

/** The sample file offered for download. */
export const STAFF_SAMPLE_CSV = toCsv([
  ["name_en", "name_bn", "designation", "phone", "email", "joining_date", "qualification", "index_no", "roles", "father_name", "mother_name", "date_of_birth", "gender", "blood_group", "employment_type", "first_joining_date", "mpo_date", "ntrca_reg_no", "ntrca_year"],
  ["Rahima Khatun", "রহিমা খাতুন", "সহকারী শিক্ষক", "01711000001", "", "10/01/2015", "বিএসসি, বিএড", "1234567", "শিক্ষক; শ্রেণি শিক্ষক", "আব্দুল করিম", "সালমা বেগম", "14/05/1986", "মহিলা", "B+", "স্থায়ী", "10/01/2012", "01/07/2016", "100212345", "2011"],
  ["Karim Uddin", "করিম উদ্দিন", "সহকারী শিক্ষক", "01711000002", "karim@example.com", "2018-03-01", "এমএ", "", "শিক্ষক", "", "", "1990-02-01", "পুরুষ", "O+", "অস্থায়ী", "", "", "", ""],
  ["Salma Begum", "সালমা বেগম", "অফিস সহকারী", "01711000003", "", "", "", "", "অফিস স্টাফ", "", "", "", "মহিলা", "", "স্থায়ী", "", "", "", ""],
  ["Abdul Malek", "আব্দুল মালেক", "নৈশ প্রহরী", "01711000004", "", "", "", "", "", "", "", "", "", "", "", "", "", "", ""],
]);
