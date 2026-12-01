// Development only (T15.8): made-up class plans and homework for a test school, so the pages have
// something to show. For every section-subject with a teacher this year: last week's plans
// published and mostly taught (a few partly / not), this week's a mix (published, waiting,
// draft), a few drafts for next week (the school's weekly or daily choice; daily: only the routine's
// class days). Homework for every other pair: one past (with the teacher's ticks), one coming.
// Running it again adds nothing (a plan per pair and date is unique; homework per pair and due date).
import { addDays, dateOnly } from "@/lib/dates";
import { forSchool } from "@/server/db/school-db";
import { lessonPlanSettings, weekBoard } from "@/server/lessons/lesson-plans";
import { weekStartOf } from "@/server/services/lesson-plan";

const TOPICS = ["পাঠ পরিচিতি ও মূল ধারণা", "সংজ্ঞা ও উদাহরণ", "অনুশীলনী: প্রথম অংশ", "অনুশীলনী: দ্বিতীয় অংশ", "দলগত কাজ ও আলোচনা", "পুনরালোচনা ও ছোট পরীক্ষা", "নতুন অধ্যায়ের শুরু", "সমস্যা সমাধান"];
const FIELDS = {
  outcomes: "পাঠ শেষে শিক্ষার্থীরা মূল ধারণাটি নিজের ভাষায় বলতে পারবে এবং দুটি উদাহরণ দিতে পারবে।",
  method: "আলোচনা, বোর্ডে উদাহরণ, জোড়ায় কাজ; শেষে তিনটি প্রশ্নে যাচাই।",
  materials: "পাঠ্যবই, চার্ট, বোর্ড",
  assessment: "মৌখিক প্রশ্ন; বাড়ির কাজ: অনুশীলনীর ১–৫ নম্বর।",
};

type Status = "DRAFT" | "SUBMITTED" | "PUBLISHED";
type Board = Awaited<ReturnType<typeof weekBoard>>;

export async function fillLessonPlansDemo(schoolId: number, today: string) {
  const sdb = forSchool(schoolId);
  const admin = await sdb.user.findFirst({ where: { isActive: true, roles: { some: { role: "ADMIN" } } }, orderBy: { id: "asc" }, select: { id: true } });
  if (!admin) throw new Error("The school has no admin login.");
  const writer = { id: admin.id, roles: ["ADMIN" as const] };
  const settings = await lessonPlanSettings(sdb);
  const thisWeek = weekStartOf(today);
  const weeks = [addDays(thisWeek, -7), thisWeek, addDays(thisWeek, 7)];
  let plans = 0;
  let homework = 0;
  let checks = 0;

  const staffIds = new Set<number>();
  const boards: Board[] = [];
  for (const w of weeks) {
    const b = await weekBoard(sdb, writer, w);
    b.rows.forEach((r) => staffIds.add(r.staffId));
    boards.push(b);
  }
  const userOf = new Map((await sdb.staff.findMany({ where: { id: { in: [...staffIds] } }, select: { id: true, userId: true } })).map((s) => [s.id, s.userId]));
  const now = new Date();

  const make = async (r: Board["rows"][number], i: number, date: string, status: Status, taught: string | null, n: number) => {
    const exists = await sdb.lessonPlan.findFirst({ where: { sectionId: r.sectionId, subjectId: r.subjectId, kind: settings.mode, date: dateOnly(date) }, select: { id: true } });
    if (exists) return;
    const handed = status !== "DRAFT";
    await sdb.lessonPlan.create({
      data: {
        schoolId, sessionId: r.sessionId, sectionId: r.sectionId, subjectId: r.subjectId, kind: settings.mode, date: dateOnly(date),
        topic: TOPICS[(i + n) % TOPICS.length], ...FIELDS, status, authorId: userOf.get(r.staffId) ?? admin.id,
        submittedAt: handed ? now : null, publishedAt: status === "PUBLISHED" ? now : null,
        reviewedAt: status === "PUBLISHED" && settings.approval ? now : null, reviewedById: status === "PUBLISHED" && settings.approval ? admin.id : null,
        taught, taughtNote: taught === "PARTIAL" ? "অনুশীলনীর শেষ দুটি প্রশ্ন বাকি" : taught === "NOT_DONE" ? "সেদিন বিদ্যালয়ে অনুষ্ঠান ছিল" : null,
      },
    });
    plans++;
  };
  const taughtFor = (i: number) => (i % 7 === 6 ? "NOT_DONE" : i % 5 === 3 ? "PARTIAL" : "DONE");
  const thisWeekStatus = (i: number): Status => (i % 4 === 0 ? "DRAFT" : i % 4 === 1 && settings.approval ? "SUBMITTED" : "PUBLISHED");

  for (const [w, b] of boards.entries()) {
    for (const [i, r] of b.rows.entries()) {
      if (settings.mode === "WEEKLY") {
        if (w === 0) await make(r, i, weeks[0], "PUBLISHED", taughtFor(i), w);
        else if (w === 1) {
          const st = thisWeekStatus(i);
          await make(r, i, weeks[1], st, st === "PUBLISHED" && i % 3 === 0 ? "DONE" : null, w);
        } else if (i % 3 === 0) await make(r, i, weeks[2], "DRAFT", null, w);
      } else {
        for (const [d, day] of r.daily.filter((x) => x.hasClass).entries()) {
          if (w === 2) continue; // next week: not yet
          const past = day.date < today;
          const st = w === 0 || past ? "PUBLISHED" : thisWeekStatus(i + d);
          await make(r, i + d, day.date, st, w === 0 || past ? taughtFor(i + d) : null, d);
        }
      }
    }
  }

  // homework: every other pair, one past (ticked) and one coming
  for (const [i, r] of boards[1].rows.entries()) {
    if (i % 2 || homework >= 40) continue;
    for (const [due, given, title] of [[addDays(today, -2), addDays(today, -5), "অনুশীলনী: প্রথম অংশ, ১–৫ নম্বর"], [addDays(today, 2), today, "পরের পাঠের প্রশ্নগুলোর উত্তর খাতায় লেখো"]] as const) {
      const exists = await sdb.homework.findFirst({ where: { sectionId: r.sectionId, subjectId: r.subjectId, dueDate: dateOnly(due) }, select: { id: true } });
      if (exists) continue;
      const h = await sdb.homework.create({
        data: { schoolId, sessionId: r.sessionId, sectionId: r.sectionId, subjectId: r.subjectId, title, details: "পাঠ্যবই দেখে নিজে করবে; পরিষ্কার হাতে লিখবে।", dueDate: dateOnly(due), createdById: userOf.get(r.staffId) ?? admin.id, createdAt: dateOnly(given) },
        select: { id: true, createdById: true },
      });
      homework++;
      if (due < today) {
        const roster = await sdb.enrollment.findMany({ where: { sectionId: r.sectionId, sessionId: r.sessionId, status: "ACTIVE" }, select: { id: true, roll: true } });
        if (roster.length) {
          await sdb.homeworkCheck.createMany({ data: roster.map((e) => ({ schoolId, homeworkId: h.id, enrollmentId: e.id, done: e.roll % 7 !== 0, checkedById: h.createdById })) });
          checks += roster.length;
        }
      }
    }
  }
  return { mode: settings.mode, plans, homework, checks };
}
