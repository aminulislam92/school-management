// /admin/time-attendance/settings — time attendance's rules (T23.1): duty hours of the two shifts,
// grace, half a day, leaving early, "N late = 1 absent", when a punch counts as the way out, the
// students' late time, how staff and students may punch, the guardians' SMS; and the staff's shifts.
import { Suspense } from "react";
import { getLocale, getTranslations } from "next-intl/server";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { getSchoolDb } from "@/lib/tenant";
import { requirePermission } from "@/server/auth/dal";
import { staffShifts, taSettings } from "@/server/time-attendance/ta-settings";
import { templateCount } from "@/server/time-attendance/bio-sync";
import { TaSettingsForm } from "./ta-settings-form";
import { StaffShiftsForm } from "./staff-shifts-form";

export default async function TimeAttendanceSettingsPage() {
  const t = await getTranslations("timeAttendance");
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("hint")}</p>
      </div>
      <Suspense fallback={<Skeleton className="h-[40rem] w-full max-w-3xl" />}>
        <Settings />
      </Suspense>
    </div>
  );
}

async function Settings() {
  await requirePermission("timeAttendance.setup");
  const t = await getTranslations("timeAttendance");
  const bn = (await getLocale()) === "bn";
  const { sdb } = await getSchoolDb();
  const [settings, staff, templates] = await Promise.all([taSettings(sdb), staffShifts(sdb), templateCount(sdb)]);
  return (
    <div className="max-w-3xl space-y-6">
      <TaSettingsForm saved={settings} templates={templates} />
      <Card id="staff-shifts">
        <CardHeader>
          <CardTitle>{t("shifts.title")}</CardTitle>
          <p className="text-sm text-muted-foreground">{t("shifts.hint")}</p>
        </CardHeader>
        <CardContent>
          <StaffShiftsForm rows={staff.map((s) => ({ id: s.id, name: (bn ? s.nameBn : null) || s.nameEn, designation: s.designation, shift: s.dutyShift }))} />
        </CardContent>
      </Card>
    </div>
  );
}
