// Development only (npm run demo:exams, after npm run demo:results): the routine of the two demo
// exams, through the app's own code where there is one (saveExamSitting), to test the exam
// routine (T9.2), its warnings, the admit cards and the guardian portal.
//   annual        starts on the first school day a week from today (so the portal shows it as
//                 coming), 10:00–1:00; Play–KG 10:00–12:00 (their own sitting); one paper a school
//                 day per class, the religion papers of a class on one day; a demo holiday on the
//                 4th day is skipped. Clean: no warnings.
//   half-yearly   the same plan six months earlier, with four mistakes on purpose in one class
//                 (a clash, a paper on a day off, one without a date, one after the last day) for
//                 the warnings — the tester fixes them on the routine page.
//   both          classes six–eight: physical education, arts & crafts, work and life skills — marked
//                 in school, not in the routine or on the admit card (T9.1 "in the routine" off,
//                 these exams only; the class setup stays as it is).
// Run again: the dates and sittings of these two exams are set afresh; marks are not touched.
import "server-only";
import { addDays, dateOnly, ymdOf } from "@/lib/dates";
import type { SchoolDb } from "@/server/db/school-db";
import { saveExamSitting } from "@/server/exams/routine";
import { offDays } from "@/server/school/off-days";
import { planExamDates, schoolDays, type DemoPaper } from "./exam-dates";
import { DEMO_EXAMS } from "./results-fill";

export const DEMO_HOLIDAY = "ডেমো ছুটি (রুটিন টেস্ট)";
export const USUAL = { start: "10:00", end: "13:00" };
export const JUNIOR = { start: "10:00", end: "12:00", upToOrder: 3 }; // Play, Nursery, KG
/** Classes six–eight (orders 9–11): papers marked in school, not in the routine (marks still given). */
export const notInRoutine = (s: { nameBn: string; nameEn: string }, classOrder: number) =>
  classOrder >= 9 && classOrder <= 11 && (/শারীরিক|চারু|কারু|জীবনমুখী/.test(s.nameBn) || /physical|arts|craft|life skill/i.test(s.nameEn));

type Mistake = { kind: "clash" | "offDay" | "undated" | "outside"; code: string; with?: string; date: string | null };
export type ExamsDemo = {
  sessions: {
    name: string;
    exams: { key: "half" | "annual"; id: number; name: string; start: string; end: string; classes: number; papers: number }[];
    hidden: string[];
    mistakes: { className: string; list: Mistake[] } | null;
  }[];
  holiday: string | null;
  guardian: { className: string; section: string; roll: number; student: string; phone: string } | null;
};

export async function fillExamsDemo(sdb: SchoolDb, schoolId: number, actorId: number, today: string): Promise<ExamsDemo> {
  const out: ExamsDemo = { sessions: [], holiday: null, guardian: null };
  const setting = await sdb.schoolSetting.findFirst({ select: { weeklyHolidays: true } });
  const weekly = new Set((setting?.weeklyHolidays as string[] | undefined) ?? []);
  const sessions = await sdb.academicSession.findMany({ where: { isCurrent: true }, select: { id: true, name: true } });

  // the annual exam a week from today; its demo holiday on the 4th school day (made once)
  const base = await offDays(sdb, addDays(today, 7), addDays(today, 60));
  const annualStart = schoolDays(addDays(today, 7), 1, (d) => base.has(d))[0];
  const holidayDay = schoolDays(annualStart, 4, (d) => base.has(d))[3];
  const hadHoliday = await sdb.holiday.findFirst({ where: { title: DEMO_HOLIDAY, date: { gte: dateOnly(annualStart) } }, select: { date: true } });
  if (hadHoliday) out.holiday = ymdOf(hadHoliday.date);
  else if (!(await sdb.holiday.findFirst({ where: { date: dateOnly(holidayDay) }, select: { id: true } }))) {
    await sdb.holiday.create({ data: { schoolId, date: dateOnly(holidayDay), title: DEMO_HOLIDAY, onWebsite: false } }); // a test of the routine, not for the website
    out.holiday = holidayDay;
  }
  const halfStart = schoolDays(addDays(annualStart, -182), 1, (d) => weekly.has(weekdayCode(d)))[0];

  for (const session of sessions) {
    const exams = await sdb.exam.findMany({ where: { sessionId: session.id, name: { in: DEMO_EXAMS.map((e) => e.name) } }, select: { id: true, name: true } });
    if (!exams.length) continue;
    const row: ExamsDemo["sessions"][number] = { name: session.name, exams: [], hidden: [], mistakes: null };
    const hidden = new Set<string>();
    for (const def of DEMO_EXAMS) {
      const exam = exams.find((e) => e.name === def.name);
      if (!exam) continue;
      const key = def.key as "half" | "annual";
      const start = key === "annual" ? annualStart : halfStart;
      const subjects = await sdb.examSubject.findMany({
        where: { examId: exam.id },
        select: { id: true, classId: true, subjectId: true, inRoutine: true, class: { select: { nameBn: true, order: true } }, subject: { select: { code: true, nameBn: true, nameEn: true, religion: true } } },
      });
      // start afresh: no dates or own sittings; PE and arts out of the routine
      await sdb.examSubject.updateMany({ where: { examId: exam.id }, data: { examDate: null, startTime: null, endTime: null } });
      const hide = subjects.filter((s) => s.inRoutine && notInRoutine(s.subject, s.class.order)).map((s) => s.id);
      if (hide.length) await sdb.examSubject.updateMany({ where: { id: { in: hide } }, data: { inRoutine: false } });
      for (const s of subjects) if (notInRoutine(s.subject, s.class.order)) hidden.add(`${s.subject.code} ${s.subject.nameBn}`);
      await saveExamSitting(sdb, schoolId, exam.id, USUAL, actorId);

      const inRoutine = subjects.filter((s) => s.inRoutine && !hide.includes(s.id));
      const setup = await sdb.classSubject.findMany({ where: { classId: { in: [...new Set(inRoutine.map((s) => s.classId))] } }, select: { classId: true, subjectId: true, sortOrder: true } });
      const order = (s: (typeof inRoutine)[number]) => setup.find((r) => r.classId === s.classId && r.subjectId === s.subjectId)?.sortOrder ?? 999;
      const papers: DemoPaper[] = inRoutine.map((s) => ({ id: s.id, classId: s.classId, code: s.subject.code, order: order(s), religion: !!s.subject.religion }));
      const off = await offDays(sdb, start, addDays(start, 90));
      const plan = planExamDates(papers, start, (d) => off.has(d));
      for (const [id, date] of plan.dates) await sdb.examSubject.update({ where: { id }, data: { examDate: dateOnly(date) } });
      const juniors = inRoutine.filter((s) => s.class.order <= JUNIOR.upToOrder).map((s) => s.id);
      if (juniors.length) await sdb.examSubject.updateMany({ where: { id: { in: juniors } }, data: { startTime: JUNIOR.start, endTime: JUNIOR.end } });
      const end = plan.last ?? start;
      await sdb.exam.update({ where: { id: exam.id }, data: { startDate: dateOnly(start), endDate: dateOnly(end) } });

      // the half-yearly exam's mistakes on purpose: class six if it is there, else the first class with 5 papers
      if (key === "half") {
        const byClass = new Map<number, typeof inRoutine>();
        for (const s of inRoutine) if (!s.subject.religion) byClass.set(s.classId, [...(byClass.get(s.classId) ?? []), s]);
        const pick = [...byClass.values()].filter((l) => l.length >= 5).sort((a, b) => Math.abs(a[0].class.order - 9) - Math.abs(b[0].class.order - 9))[0];
        if (pick) {
          const [p1, p2, p3, p4, p5] = [...pick].sort((a, b) => order(a) - order(b) || a.subject.code.localeCompare(b.subject.code));
          const d1 = plan.dates.get(p1.id)!;
          const dayOff = [...off.entries()].find(([d, o]) => d > d1 && o.kind === "weekly")?.[0] ?? addDays(d1, 1);
          const after = addDays(end, 3);
          await sdb.examSubject.update({ where: { id: p2.id }, data: { examDate: dateOnly(d1) } });
          await sdb.examSubject.update({ where: { id: p3.id }, data: { examDate: dateOnly(dayOff) } });
          await sdb.examSubject.update({ where: { id: p4.id }, data: { examDate: null } });
          await sdb.examSubject.update({ where: { id: p5.id }, data: { examDate: dateOnly(after) } });
          row.mistakes = {
            className: p1.class.nameBn,
            list: [
              { kind: "clash", code: p2.subject.code, with: p1.subject.code, date: d1 },
              { kind: "offDay", code: p3.subject.code, date: dayOff },
              { kind: "undated", code: p4.subject.code, date: null },
              { kind: "outside", code: p5.subject.code, date: after },
            ],
          };
        }
      }
      row.exams.push({ key, id: exam.id, name: exam.name, start, end, classes: new Set(inRoutine.map((s) => s.classId)).size, papers: inRoutine.length });
    }
    row.hidden = [...hidden];
    out.sessions.push(row);
  }

  // a guardian to log in with: the first child (by class, section, roll) with a primary guardian
  const en = await sdb.enrollment.findFirst({
    where: { session: { isCurrent: true }, status: "ACTIVE", student: { status: "ACTIVE", guardians: { some: { isPrimary: true } } }, class: { order: { gte: 9 } } },
    orderBy: [{ class: { order: "asc" } }, { section: { name: "asc" } }, { roll: "asc" }],
    select: { roll: true, class: { select: { nameBn: true } }, section: { select: { name: true } }, student: { select: { nameBn: true, guardians: { where: { isPrimary: true }, select: { guardian: { select: { phone: true } } } } } } },
  });
  if (en) out.guardian = { className: en.class.nameBn, section: en.section?.name ?? "", roll: en.roll, student: en.student.nameBn, phone: en.student.guardians[0]?.guardian.phone ?? "" };
  return out;
}

const weekdayCode = (ymd: string) => ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"][dateOnly(ymd).getUTCDay()];

const KIND: Record<Mistake["kind"], string> = { clash: "একই দিনে দুই বিষয় (clash)", offDay: "ছুটির দিনে", undated: "তারিখ নেই", outside: "শেষ তারিখের পরে" };

export function examsReadme(school: string, d: ExamsDemo): string {
  return [
    `# ${school}: পরীক্ষার রুটিন টেস্টের ডেমো`,
    "",
    "`npm run demo:exams` দিয়ে বানানো (আগে `npm run demo:results`)। আবার চালালে এই দুই পরীক্ষার তারিখ ও সময় নতুন করে বসে; নম্বর বদলায় না।",
    "",
    ...d.sessions.flatMap((s) => [
      `## সেশন ${s.name}`,
      "",
      "| পরীক্ষা | শুরু | শেষ | ক্লাস | বিষয় (রুটিনে) | পাতা |",
      "| --- | --- | --- | --- | --- | --- |",
      ...s.exams.map((e) => `| ${e.name} | ${e.start} | ${e.end} | ${e.classes} | ${e.papers} | /admin/exams/${e.id}/routine |`),
      "",
      `- সাধারণ সময় ${USUAL.start}–${USUAL.end}; প্লে–কেজি ${JUNIOR.start}–${JUNIOR.end} (বিষয়ের নিজের সময়)।`,
      `- ষষ্ঠ–অষ্টমে রুটিনে নেই, নম্বর আছে: ${s.hidden.length ? s.hidden.join(", ") : "এমন কোনো বিষয় পাওয়া যায়নি"}`,
      ...(s.mistakes
        ? ["", `### অর্ধবার্ষিকে ইচ্ছা করে রাখা ভুল (${s.mistakes.className})`, "", ...s.mistakes.list.map((m) => `- ${KIND[m.kind]}: ${m.code}${m.with ? ` (${m.with}-এর সাথে)` : ""}${m.date ? ` — ${m.date}` : ""}`)]
        : []),
      "",
    ]),
    `- ডেমো ছুটি: ${d.holiday ?? "বানানো হয়নি (সেদিন আগে থেকেই ছুটি আছে)"} — বার্ষিক পরীক্ষা এই দিন বাদ দিয়েছে।`,
    d.guardian
      ? `- অভিভাবক লগইন: ${d.guardian.className}, শাখা ${d.guardian.section}, রোল ${d.guardian.roll} (${d.guardian.student}) — ফোন \`${d.guardian.phone}\``
      : "- অভিভাবক লগইনের জন্য প্রাথমিক অভিভাবকসহ শিক্ষার্থী পাওয়া যায়নি।",
    "",
  ].join("\n");
}
