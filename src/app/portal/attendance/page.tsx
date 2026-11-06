// /portal/attendance?month=2026-11 — the chosen child's month calendar, totals and absent days
// (US-9.1 / 9.2, T5.14). The same view as the staff's student profile.
import { Suspense } from "react";
import { getLocale, getTranslations } from "next-intl/server";
import { StudentAttendanceView } from "@/components/attendance/student-attendance-view";
import { Skeleton } from "@/components/ui/skeleton";
import { toDhakaYmd } from "@/lib/dates";
import { studentAttendance } from "@/server/attendance/student";
import { requirePortal } from "@/server/portal/children";
import { NoChild } from "../_components/no-child";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default function PortalAttendancePage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full" />}>
      <Attendance searchParams={searchParams} />
    </Suspense>
  );
}

async function Attendance({ searchParams }: { searchParams: SearchParams }) {
  const p = await requirePortal("attendance");
  if (!p.child) return <NoChild />;
  const t = await getTranslations("portal");
  const ta = await getTranslations("studentAttendance");
  const bn = (await getLocale()) === "bn";
  const m = (await searchParams).month;
  const data = await studentAttendance(p.sdb, p.child.studentId, typeof m === "string" ? m : undefined, toDhakaYmd(new Date()));
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">{t("attendanceTitle")}</h1>
      {data ? <StudentAttendanceView data={data} bn={bn} href={(month) => `/portal/attendance?month=${month}`} /> : <p className="rounded-md border p-6 text-center text-sm text-muted-foreground">{ta("notEnrolled")}</p>}
    </div>
  );
}
