// /admin/attendance             — my sections today (cards)
// /admin/attendance?section=12  — take or edit today's attendance for one section (US-5.1)
import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { ArrowLeft, CalendarOff, CheckCircle2, CircleDashed, Users } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { dateOnly, toDhakaYmd } from "@/lib/dates";
import { getSchoolDb } from "@/lib/tenant";
import { requirePermission } from "@/server/auth/dal";
import { saveAttendanceAction } from "@/server/attendance/attendance-actions";
import { attendanceSheet, mayTake, mySections, type MySection } from "@/server/attendance/attendance";
import { offDays, type OffDay } from "@/server/school/off-days";
import { AttendanceSheetForm } from "./sheet-form";

type SearchParams = Promise<{ section?: string | string[] }>;

export default function AttendancePage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <div className="space-y-6">
      <Suspense fallback={<Skeleton className="h-96 w-full max-w-3xl" />}>
        <Attendance searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Attendance({ searchParams }: { searchParams: SearchParams }) {
  const user = await requirePermission("attendance.take");
  await connection(); // "today" depends on the current time
  const today = toDhakaYmd(new Date());
  const { sdb } = await getSchoolDb();
  const sectionId = Number((await searchParams).section);
  if (sectionId) {
    // Not one of mine (or not in this school): same "not found" message, no hint which ids exist.
    const section = await mayTake(sdb, user, sectionId, today);
    return section ? <Sheet section={section} today={today} /> : <NotMine />;
  }
  return <MySections sections={await mySections(sdb, user, today)} today={today} off={(await offDays(sdb, today, today)).get(today) ?? null} />;
}

const sectionName = (s: MySection, bn: boolean) => `${bn ? s.class.nameBn : s.class.nameEn} — ${s.name}`;

async function offText(off: OffDay) {
  const t = await getTranslations("staffAttendance");
  const td = await getTranslations("generalSettings");
  return off.kind === "holiday" ? t("offHoliday", { title: off.title }) : t("offWeekly", { day: td(`days.${off.day}`) });
}

async function DayTitle({ today }: { today: string }) {
  const format = await getFormatter();
  return <p className="text-sm text-muted-foreground">{format.dateTime(dateOnly(today), { dateStyle: "full", timeZone: "UTC" })}</p>;
}

async function MySections({ sections, today, off }: { sections: MySection[]; today: string; off: OffDay | null }) {
  const t = await getTranslations("attendancePage");
  const ts = await getTranslations("sectionsPage");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  return (
    <div className="max-w-3xl space-y-4">
      <div>
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
        <DayTitle today={today} />
      </div>
      {off && (
        <p id="off-day" className="flex items-center gap-2 rounded-md border p-4 text-sm text-muted-foreground">
          <CalendarOff className="size-5 shrink-0" />
          {await offText(off)}
        </p>
      )}
      {sections.length === 0 ? (
        <p id="no-sections" className="rounded-md border p-6 text-center text-sm text-muted-foreground">{t("noSections")}</p>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2" id="my-sections">
          {sections.map((s) => (
            <li key={s.id}>
              <Link
                href={`/admin/attendance?section=${s.id}`}
                data-section={s.id}
                className="flex items-center gap-3 rounded-lg border p-4 transition-colors hover:bg-muted/50"
              >
                {off || s.students === 0 ? (
                  <CalendarOff className="size-6 shrink-0 text-muted-foreground" />
                ) : s.takenToday ? (
                  <CheckCircle2 className="size-6 shrink-0 text-emerald-600" />
                ) : (
                  <CircleDashed className="size-6 shrink-0 text-amber-500" />
                )}
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{sectionName(s, bn)}</p>
                  <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                    <span className="inline-flex items-center gap-1">
                      <Users className="size-3.5" />
                      {t("students", { n: s.students })}
                    </span>
                    {s.group && <span>{bn ? s.group.nameBn : s.group.nameEn}</span>}
                    <span>{ts(`shifts.${s.shift}`)}</span>
                  </p>
                </div>
                {!off && s.students > 0 && (s.takenToday ? <Badge variant="secondary">{t("taken")}</Badge> : <Badge variant="outline">{t("notTaken")}</Badge>)}
              </Link>
            </li>
          ))}
        </ul>
      )}
      <p className="text-xs text-muted-foreground">{t("countNote", { n: format.number(sections.length) })}</p>
    </div>
  );
}

async function Sheet({ section, today }: { section: MySection; today: string }) {
  const t = await getTranslations("attendancePage");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  const { sdb } = await getSchoolDb();
  const sheet = await attendanceSheet(sdb, section, today);
  return (
    <div className="max-w-3xl space-y-4">
      <Link href="/admin/attendance" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" />
        {t("back")}
      </Link>
      <div>
        <h1 id="sheet-title" className="text-2xl font-semibold">{sectionName(section, bn)}</h1>
        <DayTitle today={today} />
        {sheet.lastSaved && (
          <p id="last-saved" className="text-xs text-muted-foreground">
            {t("lastSaved", {
              who: bn ? (sheet.lastSaved.by.nameBn ?? sheet.lastSaved.by.nameEn) : sheet.lastSaved.by.nameEn,
              when: format.dateTime(sheet.lastSaved.at, { timeStyle: "short", timeZone: "Asia/Dhaka" }),
            })}
          </p>
        )}
      </div>
      {sheet.off ? (
        <p id="off-day" className="flex items-center gap-2 rounded-md border p-6 text-sm text-muted-foreground">
          <CalendarOff className="size-5 shrink-0" />
          {await offText(sheet.off)}
        </p>
      ) : sheet.students.length === 0 ? (
        <p id="no-students" className="rounded-md border p-6 text-center text-sm text-muted-foreground">{t("noStudents")}</p>
      ) : (
        <AttendanceSheetForm
          key={`${section.id}:${today}`}
          action={saveAttendanceAction.bind(null, { sectionId: section.id, date: today })}
          rows={sheet.students.map((s) => ({ enrollmentId: s.enrollmentId, roll: s.roll, name: bn ? s.nameBn : s.nameEn, studentCode: s.studentCode, status: s.status }))}
        />
      )}
    </div>
  );
}

async function NotMine() {
  const t = await getTranslations("attendancePage");
  return (
    <div className="max-w-3xl space-y-4">
      <Link href="/admin/attendance" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" />
        {t("back")}
      </Link>
      <p id="not-mine" className="rounded-md border p-6 text-center text-sm text-muted-foreground">{t("notMine")}</p>
    </div>
  );
}
