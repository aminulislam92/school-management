// Development only (npm run demo:results): a test school's two demo exams, its result rules and
// marks, through the app's own code — createExam (the subjects copied from the class setup),
// saveResultConfig, markSheet (who sits which subject: religion, group, electives, irregular).
//   exams   "অর্ধবার্ষিক পরীক্ষা" and "বার্ষিক পরীক্ষা" in each current session, for every class
//           with sections (reused when they are already there)
//   rules   up to class eight: the annual exam only; class nine and up: half-yearly 30% + annual 70%
//   marks   everyone, both exams, replaced on every run — except two sections of the annual exam,
//           written to Excel files instead, for testing the marks upload; in each class's first
//           section the first rolls are the planned students (results-demo.ts) with their
//           expected result.
// The results themselves are left to be made on the results page: that is what is tested.
import "server-only";
import ExcelJS from "exceljs";
import type { Role } from "@prisma/client";
import type { SchoolDb } from "@/server/db/school-db";
import { createExam, updateExam } from "@/server/exams/exams";
import { markSheet, type MarkSheet } from "@/server/exams/marks";
import { sectionTemplate } from "@/server/exams/section-marks";
import { saveResultConfig } from "@/server/results/config";
import { DEFAULT_SCALE, type GradeBand } from "@/server/services/gpa";
import { canFailWritten, CASE_TEXT, KNOWN_CASES, ability, expectedFor, knownMark, ordinaryMark, random, type DemoMark, type Expected, type KnownCase } from "./results-demo";

export const DEMO_EXAMS = [
  { key: "half", name: "অর্ধবার্ষিক পরীক্ষা", type: "HALF_YEARLY" as const },
  { key: "annual", name: "বার্ষিক পরীক্ষা", type: "ANNUAL" as const },
];
/** From class nine (order 12) up: half-yearly 30% + annual 70%. */
export const WEIGHTED_FROM_ORDER = 12;

type Actor = { id: number; roles: readonly Role[] };
export type KnownStudent = { className: string; section: string; roll: number; studentCode: string; name: string; case: KnownCase; compulsory: number; fourth: boolean; weighted: boolean; expected: Expected; target: string | null };
export type ResultsDemo = {
  sessions: { name: string; exams: Record<"half" | "annual", number>; classes: { name: string; method: "FINAL_ONLY" | "WEIGHTED" }[] }[];
  marks: number;
  excel: { file: string; className: string; section: string; examId: number; sectionId: number; buffer: Buffer }[];
  known: KnownStudent[];
  skipped: string[]; // classes with no subjects set up
};

/** The exams, rules and marks; `excelSections`: how many sections of the annual exam go to Excel (default 2). */
export async function fillResultsDemo(sdb: SchoolDb, schoolId: number, actor: Actor, opts: { seed?: number; excelSections?: number } = {}): Promise<ResultsDemo> {
  const r = random(opts.seed ?? 2026);
  const out: ResultsDemo = { sessions: [], marks: 0, excel: [], known: [], skipped: [] };
  const sessions = await sdb.academicSession.findMany({ where: { isCurrent: true }, select: { id: true, name: true, type: true } });
  const classes = await sdb.schoolClass.findMany({ where: { isActive: true }, orderBy: { order: "asc" }, select: { id: true, nameBn: true, order: true, level: true, sections: { where: { isActive: true }, orderBy: { name: "asc" }, select: { id: true, name: true } } } });
  const scales = await sdb.gradeScale.findMany({ orderBy: [{ isDefault: "desc" }, { id: "asc" }], select: { id: true, items: { select: { minPercent: true, maxPercent: true, letter: true, point: true, isFail: true } } } });
  const scaleRow = scales[0];
  const scale: GradeBand[] = scaleRow?.items.length
    ? scaleRow.items.map((i) => ({ minPercent: Number(i.minPercent), maxPercent: Number(i.maxPercent), letter: i.letter, point: Number(i.point), isFail: i.isFail }))
    : [...DEFAULT_SCALE];

  for (const session of sessions) {
    const mine = classes.filter((c) => (c.level === "HIGHER_SECONDARY" ? "COLLEGE" : "SCHOOL") === session.type && c.sections.length > 0);
    const withSubjects = [];
    for (const c of mine) {
      if (await sdb.classSubject.count({ where: { classId: c.id } })) withSubjects.push(c);
      else out.skipped.push(c.nameBn);
    }
    if (!withSubjects.length) continue;
    const classIds = withSubjects.map((c) => c.id);

    // the two exams (reused, with any class they lack added)
    const exams = {} as Record<"half" | "annual", number>;
    for (const e of DEMO_EXAMS) {
      const had = await sdb.exam.findFirst({ where: { sessionId: session.id, name: e.name }, select: { id: true, type: true, startDate: true, endDate: true, classes: { select: { classId: true } } } });
      if (had) {
        const missing = classIds.filter((id) => !had.classes.some((c) => c.classId === id));
        if (missing.length) {
          await updateExam(sdb, schoolId, had.id, { sessionId: session.id, name: e.name, type: had.type, startDate: null, endDate: null, classIds: [...had.classes.map((c) => c.classId), ...missing] }, actor.id);
        }
        exams[e.key as "half" | "annual"] = had.id;
      } else {
        const made = await createExam(sdb, schoolId, { sessionId: session.id, name: e.name, type: e.type, startDate: null, endDate: null, classIds }, actor.id);
        if (!made.ok) throw new Error(`exam ${e.name}: ${JSON.stringify(made.errors)}`);
        exams[e.key as "half" | "annual"] = made.id;
      }
    }

    // the result rules
    const ruled: ResultsDemo["sessions"][number]["classes"] = [];
    if (scaleRow) {
      for (const c of withSubjects) {
        const weighted = c.order >= WEIGHTED_FROM_ORDER;
        const input = weighted
          ? { method: "WEIGHTED" as const, finalExamId: null, gradeScaleId: scaleRow.id, weights: [{ examId: exams.half, weight: 30 }, { examId: exams.annual, weight: 70 }] }
          : { method: "FINAL_ONLY" as const, finalExamId: exams.annual, gradeScaleId: scaleRow.id, weights: [] };
        const saved = await saveResultConfig(sdb, schoolId, session.id, c.id, [], input, actor.id);
        if (saved.ok) ruled.push({ name: c.nameBn, method: input.method });
      }
    }
    out.sessions.push({ name: session.name, exams, classes: ruled });

    // which sections of the annual exam go to Excel: a later section of a class (its first one keeps the planned students)
    const excelWanted = opts.excelSections ?? 2;
    const excelSections = new Set<number>();
    const ordinaryFirst = [...withSubjects.filter((c) => c.order < WEIGHTED_FROM_ORDER), ...withSubjects.filter((c) => c.order >= WEIGHTED_FROM_ORDER)];
    for (const pickFrom of [ordinaryFirst.filter((c) => c.order < WEIGHTED_FROM_ORDER), ordinaryFirst.filter((c) => c.order >= WEIGHTED_FROM_ORDER), ordinaryFirst]) {
      const c = pickFrom.find((x) => x.sections.length > 1 && !x.sections.slice(1).some((s) => excelSections.has(s.id)));
      if (c && excelSections.size < excelWanted) excelSections.add(c.sections[c.sections.length - 1].id);
    }

    for (const c of withSubjects) {
      const weightedClass = c.order >= WEIGHTED_FROM_ORDER;
      const cases = KNOWN_CASES.filter((k) => k !== "weighted" || weightedClass);
      const enrollments = await sdb.enrollment.findMany({ where: { sessionId: session.id, classId: c.id }, select: { id: true, optionalSubjectId: true } });
      const fourthOf = new Map(enrollments.map((e) => [e.id, e.optionalSubjectId]));
      const level = new Map<number, number>();
      const levelOf = (id: number) => level.get(id) ?? (level.set(id, ability(r)), level.get(id)!);

      for (const [i, section] of c.sections.entries()) {
        // every subject sheet of the section, for both exams
        const sheets: Record<"half" | "annual", MarkSheet[]> = { half: [], annual: [] };
        for (const key of ["half", "annual"] as const) {
          const subjects = await sdb.examSubject.findMany({ where: { examId: exams[key], classId: c.id }, select: { id: true } });
          for (const es of subjects) {
            const sheet = await markSheet(sdb, actor, exams[key], section.id, es.id);
            if (sheet && sheet.students.length) sheets[key].push(sheet);
          }
        }
        const sitting = new Map<number, MarkSheet["students"][number]>();
        for (const s of sheets.annual) for (const st of s.students) if (!st.left) sitting.set(st.enrollmentId, st);
        const regulars = [...sitting.values()].filter((s) => !s.irregular).sort((a, b) => a.roll - b.roll);

        // the planned students: the first rolls of the first section, one case each
        const planned = new Map<number, { case: KnownCase; target: number | null }>();
        if (i === 0) {
          const subjectKey = (s: MarkSheet) => s.examSubject.subject.paperOfId ?? s.examSubject.subject.id;
          for (const [n, st] of regulars.slice(0, cases.length).entries()) {
            const k = cases[n];
            const mineAnnual = sheets.annual.filter((s) => s.students.some((x) => x.enrollmentId === st.enrollmentId));
            const fourth = fourthOf.get(st.enrollmentId) ?? null;
            const compulsoryKeys = [...new Set(mineAnnual.map(subjectKey))].filter((key) => key !== fourth);
            const hasFourth = fourth !== null && mineAnnual.some((s) => subjectKey(s) === fourth);
            if ((k === "fourthBonus" || k === "fourthFail") && !hasFourth) continue; // no 4th subject: nothing to show
            // the subject this case breaks: one whose every paper has a written part and another part
            const breakable = compulsoryKeys.find((key) => mineAnnual.filter((s) => subjectKey(s) === key).every((s) => canFailWritten(s.examSubject.split)));
            const target = k === "absent" ? (compulsoryKeys[0] ?? null) : k === "partFail" ? (breakable ?? null) : null;
            if (k === "partFail" && target === null) continue;
            planned.set(st.enrollmentId, { case: k, target });
            const targetSheet = target === null ? null : mineAnnual.find((s) => subjectKey(s) === target);
            out.known.push({
              className: c.nameBn, section: section.name, roll: st.roll, studentCode: st.studentCode, name: st.nameBn, case: k,
              compulsory: compulsoryKeys.length, fourth: hasFourth, weighted: weightedClass,
              expected: expectedFor(k, compulsoryKeys.length, hasFourth, scale, weightedClass),
              target: targetSheet ? `${targetSheet.examSubject.subject.code} ${targetSheet.examSubject.subject.nameBn}${targetSheet.examSubject.subject.paperOfId ? " (সব পত্রে)" : ""}` : null,
            });
          }
        }

        for (const key of ["half", "annual"] as const) {
          const toExcel = key === "annual" && excelSections.has(section.id);
          const rows: { examSubjectId: number; enrollmentId: number; mark: DemoMark }[] = [];
          for (const s of sheets[key]) {
            const subjectKeyOf = s.examSubject.subject.paperOfId ?? s.examSubject.subject.id;
            for (const st of s.students) {
              if (st.left) continue;
              const p = planned.get(st.enrollmentId);
              const isFourth = fourthOf.get(st.enrollmentId) === subjectKeyOf;
              const mark = p ? knownMark(p.case, key, s.examSubject.split, isFourth, p.target === subjectKeyOf) : ordinaryMark(r, levelOf(st.enrollmentId), s.examSubject.split);
              rows.push({ examSubjectId: s.examSubject.id, enrollmentId: st.enrollmentId, mark });
            }
          }
          // replace this section's marks of the exam
          await sdb.mark.deleteMany({ where: { examSubjectId: { in: sheets[key].map((s) => s.examSubject.id) }, enrollment: { sectionId: section.id } } });
          if (toExcel) {
            out.excel.push({ ...(await excelFor(exams[key], section, c.nameBn, sheets[key], rows)), className: c.nameBn, section: section.name, examId: exams[key], sectionId: section.id });
            continue;
          }
          if (rows.length) {
            await sdb.mark.createMany({
              data: rows.map((x) => ({
                schoolId, examSubjectId: x.examSubjectId, enrollmentId: x.enrollmentId, enteredById: actor.id, isAbsent: x.mark.absent,
                written: x.mark.written === null ? null : String(x.mark.written), mcq: x.mark.mcq === null ? null : String(x.mark.mcq), practical: x.mark.practical === null ? null : String(x.mark.practical),
              })),
            });
            out.marks += rows.length;
          }
        }
      }
    }
  }
  return out;
}

/** The section's marks as the marks page's own "whole section" Excel file, filled in. */
async function excelFor(examId: number, section: { id: number; name: string }, className: string, sheets: MarkSheet[], rows: { examSubjectId: number; enrollmentId: number; mark: DemoMark }[]) {
  const blank = await sectionTemplate(examId, section.id, sheets, {
    title: `${sheets[0]?.exam.name ?? ""} · ${className} (${section.name}) · সব বিষয়`,
    studentId: "Student ID", roll: "রোল", name: "শিক্ষার্থী",
    parts: { written: "লিখিত/সৃজনশীল", mcq: "বহুনির্বাচনী", practical: "ব্যবহারিক" },
    howTo: "নম্বর লিখুন (দশমিক চলবে)। কোনো বিষয়ে অনুপস্থিত হলে সেই বিষয়ের যেকোনো ঘরে A লিখুন।", sheet: "নম্বর",
  }, true);
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(blank as unknown as ArrayBuffer);
  const ws = wb.worksheets[0];
  const codeOf = new Map(sheets.flatMap((s) => s.students.map((x) => [x.studentCode, x.enrollmentId] as const)));
  for (let rowNo = 5; rowNo <= ws.rowCount; rowNo++) {
    const enrollmentId = codeOf.get(String(ws.getCell(rowNo, 1).value ?? ""));
    if (!enrollmentId) continue;
    for (let col = 4; col <= ws.getRow(3).cellCount; col++) {
      const m = /^(\d+):(written|mcq|practical)$/.exec(String(ws.getCell(3, col).value ?? ""));
      if (!m) continue;
      const row = rows.find((x) => x.examSubjectId === Number(m[1]) && x.enrollmentId === enrollmentId);
      if (!row) continue;
      ws.getCell(rowNo, col).value = row.mark.absent ? "A" : row.mark[m[2] as "written" | "mcq" | "practical"];
    }
  }
  const slug = (s: string) => s.replace(/[^\p{L}\p{N}]+/gu, "-");
  return { file: `${slug(className)}-${slug(section.name)}-${slug(sheets[0]?.exam.name ?? "exam")}.xlsx`, buffer: Buffer.from(await wb.xlsx.writeBuffer()) };
}

/** What to look at, for the person testing: the planned students and their expected result, then the checklist. */
export function resultsReadme(school: string, d: ResultsDemo): string {
  const yes = (b: boolean) => (b ? "হ্যাঁ" : "না");
  return [
    `# ${school}: রেজাল্ট টেস্টের ডেমো`,
    "",
    "`npm run demo:results` দিয়ে বানানো। আবার চালালে এই দুই পরীক্ষার নম্বর মুছে নতুন করে বসায় (পরীক্ষা আর নিয়ম থাকে)।",
    "",
    "## যা তৈরি হয়েছে",
    ...d.sessions.flatMap((s) => [
      `- সেশন **${s.name}**: \`অর্ধবার্ষিক পরীক্ষা\` আর \`বার্ষিক পরীক্ষা\``,
      ...s.classes.map((c) => `  - ${c.name}: ${c.method === "WEIGHTED" ? "অর্ধবার্ষিক ৩০% + বার্ষিক ৭০%" : "শুধু বার্ষিক পরীক্ষা"}`),
    ]),
    `- নম্বর বসানো হয়েছে: ${d.marks}টি`,
    ...(d.skipped.length ? [`- বিষয় সেট করা নেই বলে বাদ: ${d.skipped.join(", ")}`] : []),
    "",
    "## Excel দিয়ে তুলবেন (বার্ষিক পরীক্ষা)",
    d.excel.length ? "এই শাখাগুলোর বার্ষিক পরীক্ষার নম্বর ডাটাবেসে বসানো হয়নি। `excel/` ফোল্ডারের ফাইল নম্বর তোলার পাতায় \"পুরো শাখার Excel\" দিয়ে আপলোড করুন:" : "কোনো শ্রেণিতে একাধিক শাখা নেই, তাই Excel ফাইল বানানো হয়নি।",
    ...d.excel.map((e) => `- \`excel/${e.file}\` → ${e.className}, শাখা ${e.section}`),
    "",
    "## আগে থেকে জানা রেজাল্ট",
    "প্রতিটি শ্রেণির প্রথম শাখার প্রথম রোলগুলো। রেজাল্ট তৈরি করে (নবম থেকে: চূড়ান্ত রেজাল্ট) এগুলো মিলিয়ে দেখুন।",
    "",
    "| শ্রেণি | শাখা-রোল | শিক্ষার্থী | যা বসানো হয়েছে | আবশ্যিক বিষয় | ৪র্থ | যা আসার কথা | কেন |",
    "|---|---|---|---|---|---|---|---|",
    ...d.known.map((k) => {
      const exp = k.expected.passed ? `পাস, জিপিএ **${k.expected.gpa}** (${k.expected.letter})` : `**ফেল**, জিপিএ ${k.expected.gpa}`;
      const plan = CASE_TEXT[k.case].plan + (k.target ? ` (${k.target})` : "");
      return `| ${k.className} | ${k.section}-${k.roll} | ${k.name} (${k.studentCode}) | ${plan} | ${k.compulsory} | ${yes(k.fourth)} | ${exp} | ${CASE_TEXT[k.case].why} |`;
    }),
    "",
    "## হাতে যা যা দেখবেন",
    "- [ ] **নম্বর তোলা:** শিক্ষক শুধু নিজের শাখা-বিষয় দেখেন; পূর্ণমানের বেশি নম্বর দিলে আটকায়; একটি শাখার Excel নামিয়ে আবার তোলা",
    "- [ ] **Excel আপলোড:** উপরের ফাইলগুলো তুলে প্রিভিউ দেখে সেভ; ভুল ফাইল (অন্য শাখার) দিলে আটকায়",
    "- [ ] **রেজাল্ট তৈরি:** নম্বর বাকি থাকলে সতর্কতা; একটি পরীক্ষার রেজাল্ট; চূড়ান্ত রেজাল্ট (নবম থেকে ৩০/৭০)",
    "- [ ] **জানা রেজাল্ট:** উপরের টেবিলের প্রতিটি শিক্ষার্থী মিলেছে",
    "- [ ] **রিভিউ:** ট্যাবুলেশন শিট, মেধাতালিকা (সমান জিপিএ হলে মোট নম্বর), শাখার অবস্থান",
    "- [ ] **বিষয় বাদ দেওয়া:** কারো একটি পরীক্ষার একটি বিষয় বাদ দিয়ে আবার রেজাল্ট তৈরি — ফল বদলায়",
    "- [ ] **নম্বর বদলে আবার তৈরি:** একটি নম্বর ঠিক করে রেজাল্ট আবার তৈরি করলে নতুন ফল আসে",
    "- [ ] **প্রকাশ:** এখনই / নির্দিষ্ট সময়ে / প্রকাশ তুলে নেওয়া; প্রকাশের আগে পোর্টালে দেখা যায় না",
    "- [ ] **মার্কশিট:** একজনের PDF, পুরো শাখার, রেজাল্ট শিট; বাংলা ঠিক, পাতা কাটে না",
    "- [ ] **পোর্টাল:** অভিভাবক / শিক্ষার্থী লগইন করে নিজের রেজাল্ট",
    "- [ ] **অনিয়মিত পরীক্ষার্থী:** শুধু নিজের বিষয়, মেধাতালিকায় নেই",
    "",
  ].join("\n");
}
