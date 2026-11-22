// Students from a list (CSV or Excel), for a school starting with the app: check every row first
// (nothing is saved), show what is wrong where, and only when every row is right admit them all,
// one by one, through the same admitStudent() as the admission form — same rules, same Student ID
// counter, same audit. Guardians with the same mobile are linked (brothers and sisters).
// The mobile in a row belongs to the father, the mother or another guardian ("whose mobile");
// the parents' names are always kept on the student (Student.fatherName / motherName) for the
// marksheet.
import "server-only";
import ExcelJS from "exceljs";
import { ymdOf } from "@/lib/dates";
import type { SchoolDb } from "@/server/db/school-db";
import { ruleFor } from "@/server/services/electives";
import {
  excelMangled, looseName, parseCsv, readBloodGroup, readDate, readGender, readPhone, readRelation, readReligion, readSheet, splitList,
  IMPORT_COLUMNS, type ImportKey, type ImportRow,
} from "@/server/services/student-import";
import { admissionOptions, admissionWarnings, admitStudent, studentLimit, AdmissionInput } from "./admission";
import { checkEnrollment, missingReligionSubject } from "./enrollment-check";

export const MAX_IMPORT_BYTES = 2 * 1024 * 1024;

/** A problem in one row: the column (null = the whole row) and the error code ("rollTaken", "electiveCount:2"). */
export type ImportProblem = { column: ImportKey | null; code: string };
export type CheckedRow = {
  line: number;
  name: string;
  place: string; // "নবম শ্রেণি · ক · রোল 5", as typed
  problems: ImportProblem[];
  /** right, but worth a look (admitted anyway): ageForClass, birthRegYear, noReligionSubject */
  warnings: string[];
};
type Ready = { line: number; input: AdmissionInput; parents: { fatherName: string; motherName: string } };

export type FileResult = { ok: true; rows: ImportRow[] } | { ok: false; error: "tooBig" | "notReadable" | "empty" | "noHeader" | "tooMany"; missing?: string[] };

const cellText = (v: ExcelJS.CellValue): string => {
  if (v === null || v === undefined) return "";
  if (typeof v === "number") return String(v);
  if (typeof v === "string") return v;
  if (v instanceof Date) return ymdOf(v); // a date cell: Excel keeps it as a day (UTC midnight)
  if (typeof v === "object" && "richText" in v) return v.richText.map((x) => x.text).join("");
  if (typeof v === "object" && "result" in v) return cellText(v.result as ExcelJS.CellValue);
  if (typeof v === "object" && "text" in v) return String(v.text);
  return String(v);
};

/** The uploaded file (.csv, or .xlsx: its first sheet) → rows by column. */
export async function readImportFile(name: string, data: ArrayBuffer): Promise<FileResult> {
  if (data.byteLength > MAX_IMPORT_BYTES) return { ok: false, error: "tooBig" };
  let cells: string[][];
  const bytes = new Uint8Array(data);
  const isZip = bytes[0] === 0x50 && bytes[1] === 0x4b; // .xlsx is a zip file
  if (isZip || /\.xlsx$/i.test(name)) {
    const wb = new ExcelJS.Workbook();
    try {
      await wb.xlsx.load(data);
    } catch {
      return { ok: false, error: "notReadable" };
    }
    const ws = wb.worksheets[0];
    if (!ws) return { ok: false, error: "empty" };
    cells = [];
    for (let r = 1; r <= ws.rowCount; r++) {
      const row = ws.getRow(r);
      const line: string[] = [];
      for (let c = 1; c <= Math.max(row.cellCount, IMPORT_COLUMNS.length); c++) line.push(cellText(row.getCell(c).value));
      cells.push(line);
    }
  } else {
    const text = new TextDecoder("utf-8", { fatal: false }).decode(bytes);
    if (text.includes("�")) return { ok: false, error: "notReadable" }; // not UTF-8 (saved as plain "CSV" in Excel: Bangla lost)
    cells = parseCsv(text);
  }
  return readSheet(cells);
}

const FIELD_COLUMN: Record<string, ImportKey> = {
  "student.nameBn": "nameBn", "student.nameEn": "nameEn", "student.dateOfBirth": "dateOfBirth", "student.admissionDate": "admissionDate",
  "student.gender": "gender", "student.religion": "religion", "student.bloodGroup": "bloodGroup", "student.birthRegNo": "birthRegNo",
  "student.presentAddress": "presentAddress", "student.permanentAddress": "permanentAddress",
  "guardians.0.phone": "phone", "guardians.0.relation": "phoneOf",
  "enrollment.sectionId": "section", "enrollment.roll": "roll", "enrollment.groupId": "group",
  "enrollment.electiveSubjectIds": "electives", "enrollment.optionalSubjectId": "fourth",
};

/**
 * Check every row against the school (classes, sections, groups, subjects of `sessionId`) and
 * against each other (the same roll twice). Nothing is saved.
 */
export async function checkImport(sdb: SchoolDb, sessionId: number, rows: ImportRow[]): Promise<{ rows: CheckedRow[]; ready: Ready[]; formProblem: string | null }> {
  const [opts, session, limit] = await Promise.all([
    admissionOptions(sdb),
    sdb.academicSession.findUnique({ where: { id: sessionId }, select: { id: true, startDate: true } }),
    studentLimit(sdb),
  ]);
  if (!session) return { rows: [], ready: [], formProblem: "session" };
  const sessionStart = ymdOf(session.startDate);
  const seenRoll = new Map<string, number>();
  const seenBrn = new Map<string, number>();
  const checked: CheckedRow[] = [];
  const ready: Ready[] = [];

  for (const row of rows) {
    const c = (k: ImportKey) => row.cells[k] ?? "";
    const problems: ImportProblem[] = [];
    const add = (column: ImportKey | null, code: string) => {
      if (!problems.some((p) => p.column === column)) problems.push({ column, code });
    };
    for (const col of IMPORT_COLUMNS) if (col.required && !c(col.key)) add(col.key, "required");

    // class → section → group → subjects
    const cls = c("class") ? opts.classes.find((x) => [x.nameBn, x.nameEn].some((n) => looseName(n) === looseName(c("class")))) : undefined;
    if (c("class") && !cls) add("class", "classUnknown");
    const sections = cls ? opts.sections.filter((s) => s.classId === cls.id && looseName(s.name) === looseName(c("section"))) : [];
    if (cls && c("section") && sections.length === 0) add("section", "sectionUnknown");
    if (sections.length > 1) add("section", "sectionTwice"); // the same name in two shifts / versions
    const section = sections.length === 1 ? sections[0] : undefined;
    let groupId: number | null = null;
    if (cls?.hasGroups) {
      const g = c("group") ? opts.groups.find((x) => [x.nameBn, x.nameEn].some((n) => looseName(n) === looseName(c("group")))) : undefined;
      if (c("group") && !g) add("group", "groupUnknown");
      groupId = g?.id ?? section?.groupId ?? null;
      if (!c("group") && groupId === null) add("group", "required");
    }
    const offered = cls ? opts.electives.filter((e) => e.classId === cls.id && (e.groupId === null || e.groupId === groupId)) : [];
    const subject = (v: string) => offered.find((e) => e.code === v.replace(/\D/g, "") || [e.nameBn, e.nameEn].some((n) => looseName(n) === looseName(v)));
    const fourth = c("fourth") ? subject(c("fourth")) : undefined;
    if (cls && c("fourth") && !fourth) add("fourth", "subjectUnknown");
    let electives: number[] = [];
    if (c("electives")) {
      const found = splitList(c("electives")).map(subject);
      if (found.some((x) => !x)) add("electives", "subjectUnknown");
      electives = found.filter((x) => x !== undefined).map((x) => x.id);
      if (fourth && !electives.includes(fourth.id)) electives.push(fourth.id);
    } else if (cls) {
      // Not given: work it out when there is only one way (Science: 4th Higher Math → Biology is the other).
      const rule = ruleFor(opts.electiveRules.filter((r) => r.classId === cls.id), groupId);
      // a 4th that names its partner (Agriculture → Biology): that one is the main subject
      const main = fourth?.needs && offered.some((e) => e.id === fourth.needs) ? [fourth.needs] : offered.filter((e) => !e.fourthOnly && e.id !== fourth?.id).map((e) => e.id);
      const need = rule ? rule.pick - (fourth ? 1 : 0) : 0;
      if (need <= 0) electives = fourth ? [fourth.id] : [];
      else if (main.length === need) electives = [...(fourth ? [fourth.id] : []), ...main];
      else add("electives", fourth ? "electivesNeeded" : "fourthNeeded");
    }

    // the student
    const dateOfBirth = c("dateOfBirth") ? readDate(c("dateOfBirth")) : null;
    if (c("dateOfBirth") && !dateOfBirth) add("dateOfBirth", "date");
    const admissionDate = c("admissionDate") ? readDate(c("admissionDate")) : sessionStart;
    if (!admissionDate) add("admissionDate", "date");
    const gender = c("gender") ? readGender(c("gender")) : null;
    if (c("gender") && !gender) add("gender", "gender");
    const religion = c("religion") ? readReligion(c("religion")) : null;
    if (c("religion") && !religion) add("religion", "religion");
    const blood = readBloodGroup(c("bloodGroup"));
    if (blood === undefined) add("bloodGroup", "bloodGroup");
    if (c("birthRegNo") && excelMangled(c("birthRegNo"))) add("birthRegNo", "excelNumber");

    // the guardian with the mobile
    const phone = c("phone") ? readPhone(c("phone")) : null;
    if (c("phone") && !phone) add("phone", "phone");
    const relation = c("phoneOf") ? readRelation(c("phoneOf")) : null;
    if (c("phoneOf") && !relation) add("phoneOf", "relation");
    if (relation === "OTHER" && !c("otherGuardian")) add("otherGuardian", "required");
    if (relation === "OTHER" && !c("otherRelation")) add("otherRelation", "required");
    if (c("otherRelation").length > 40) add("otherRelation", "relationLabel");
    const guardianName = relation === "FATHER" ? c("fatherName") : relation === "MOTHER" ? c("motherName") : c("otherGuardian");
    for (const k of ["fatherName", "motherName", "otherGuardian"] as const) if (c(k) && c(k).length < 2) add(k, "guardianName");

    const parsed = AdmissionInput.safeParse({
      student: {
        nameBn: c("nameBn"), nameEn: c("nameEn"), dateOfBirth: dateOfBirth ?? "", gender: gender ?? "", religion: religion ?? "",
        bloodGroup: blood ?? "", birthRegNo: c("birthRegNo"), presentAddress: c("presentAddress"), permanentAddress: c("permanentAddress"),
        sameAddress: false, previousSchool: "", admissionDate: admissionDate ?? "", fatherName: c("fatherName"), motherName: c("motherName"),
      },
      guardians: [{ relation: relation ?? "", relationLabel: relation === "OTHER" ? c("otherRelation") : "", name: guardianName, phone: phone ?? "", nid: "", occupation: "", isPrimary: true }],
      enrollment: { sessionId: session.id, sectionId: section?.id ?? 0, roll: c("roll"), groupId: groupId ?? "", electiveSubjectIds: electives, optionalSubjectId: fourth?.id ?? "" },
    });
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        const path = issue.path.join(".");
        const column = FIELD_COLUMN[path] ?? (path === "guardians.0.name" ? (relation === "FATHER" ? "fatherName" : relation === "MOTHER" ? "motherName" : "otherGuardian") : null);
        // what was already found above says it better (an empty cell is "required", not "wrong")
        if (column && (problems.some((p) => p.column === column) || !c(column))) continue;
        if (column === null && (path.startsWith("enrollment") || path.startsWith("guardians"))) continue;
        if (path.startsWith("enrollment") && (!cls || !section)) continue; // the class or section itself is the problem
        if (column === "fourth" && problems.some((p) => p.column === "electives")) continue; // one cause, said once
        add(column, issue.message);
      }
    }

    // against the other rows, then the database (only for a row that is right so far)
    if (section && c("roll")) {
      const key = `${section.id}:${Number(c("roll").replace(/\D/g, ""))}`;
      if (seenRoll.has(key)) add("roll", `rollTwice:${seenRoll.get(key)}`);
      else seenRoll.set(key, row.line);
    }
    if (parsed.success && parsed.data.student.birthRegNo) {
      const brn = parsed.data.student.birthRegNo;
      if (seenBrn.has(brn)) add("birthRegNo", `birthRegTwice:${seenBrn.get(brn)}`);
      else seenBrn.set(brn, row.line);
    }
    const warnings: string[] = [];
    if (parsed.success && problems.length === 0) {
      const en = await checkEnrollment(sdb, parsed.data.enrollment);
      if (!en.ok) add(FIELD_COLUMN[en.field] ?? null, en.code);
      else {
        warnings.push(...admissionWarnings(parsed.data.student, en.cls.order));
        if (await missingReligionSubject(sdb, en.cls.id, en.groupId, parsed.data.student.religion)) warnings.push("noReligionSubject");
      }
      const brn = parsed.data.student.birthRegNo;
      const taken = brn ? await sdb.student.findFirst({ where: { birthRegNo: brn }, select: { studentCode: true } }) : null;
      if (taken) add("birthRegNo", `birthRegTaken:${taken.studentCode}`);
    }

    checked.push({ line: row.line, name: c("nameBn") || c("nameEn"), place: [c("class"), c("section"), c("roll")].filter(Boolean).join(" · "), problems, warnings: problems.length ? [] : warnings });
    if (parsed.success && problems.length === 0) ready.push({ line: row.line, input: parsed.data, parents: { fatherName: c("fatherName"), motherName: c("motherName") } });
  }

  const formProblem = limit.max !== null && limit.active + ready.length > limit.max ? `planLimit:${limit.max - limit.active}` : null;
  return { rows: checked, ready, formProblem };
}

export type ImportOutcome = {
  created: { line: number; studentId: number; studentCode: string; name: string }[];
  failed: { line: number; name: string; code: string }[];
};

/**
 * Admit every row — only when all of them are right (checked again here, never trusting the
 * page). One transaction per student: a row that fails at the last moment (the same roll taken
 * meanwhile) doesn't undo the others, and is reported.
 */
export async function runImport(sdb: SchoolDb, schoolId: number, sessionId: number, rows: ImportRow[], actorId: number) {
  const check = await checkImport(sdb, sessionId, rows);
  if (check.formProblem || check.ready.length !== rows.length) return { ok: false as const, check };
  const out: ImportOutcome = { created: [], failed: [] };
  for (const r of check.ready) {
    const res = await admitStudent(sdb, schoolId, r.input, actorId, { acceptWarnings: true, parents: r.parents });
    if (res.ok) out.created.push({ line: r.line, studentId: res.studentId, studentCode: res.studentCode, name: r.input.student.nameBn });
    else out.failed.push({ line: r.line, name: r.input.student.nameBn, code: Object.values(res.errors)[0] ?? "form" });
  }
  return { ok: true as const, ...out };
}
