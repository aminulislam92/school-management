// /admin/time-attendance — today so far (T23.7): staff in / late / not yet / on leave, students
// who punched, machines online, the latest punches. Fetched again every minute.
import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { cn } from "cn";
import { AutoRefresh } from "@/components/auto-refresh";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { toDhakaYmd } from "@/lib/dates";
import { getSchoolDb } from "@/lib/tenant";
import { requirePermission } from "@/server/auth/dal";
import { liveBoard } from "@/server/time-attendance/reports";

export default async function TodayPage() {
  const t = await getTranslations("timeAttendance.today");
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("hint")}</p>
      </div>
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <Board />
      </Suspense>
    </div>
  );
}

async function Board() {
  await requirePermission("timeAttendance.setup");
  await connection();
  const t = await getTranslations("timeAttendance.today");
  const tm = await getTranslations("timeAttendance.methods");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  const now = new Date();
  const today = toDhakaYmd(now);
  const { sdb } = await getSchoolDb();
  const b = await liveBoard(sdb, today, now);
  const n = (x: number) => format.number(x);
  const stat = (label: string, value: number, tone = "") => (
    <div className="rounded-md border p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className={cn("text-2xl font-semibold tabular-nums", tone)}>{n(value)}</p>
    </div>
  );

  return (
    <div className="space-y-6">
      <AutoRefresh seconds={60} />
      <Card>
        <CardHeader><CardTitle>{t("staff", { n: b.staff.total })}</CardTitle></CardHeader>
        <CardContent className="grid grid-cols-2 gap-3 sm:grid-cols-5" id="today-staff">
          {stat(t("present"), b.staff.present, "text-emerald-700 dark:text-emerald-400")}
          {stat(t("late"), b.staff.late, "text-amber-600 dark:text-amber-400")}
          {stat(t("notYet"), b.staff.notYet)}
          {stat(t("leave"), b.staff.leave, "text-sky-700 dark:text-sky-400")}
          {stat(t("absent"), b.staff.absent, "text-red-700 dark:text-red-300")}
        </CardContent>
        <CardContent className="pt-0"><Link href="/admin/time-attendance/staff" className="text-sm text-primary hover:underline">{t("staffDays")}</Link></CardContent>
      </Card>
      <div className="grid gap-4 sm:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>{t("students", { n: b.students.total })}</CardTitle></CardHeader>
          <CardContent className="grid grid-cols-2 gap-3" id="today-students">
            {stat(t("studentsIn"), b.students.in, "text-emerald-700 dark:text-emerald-400")}
            {stat(t("late"), b.students.late, "text-amber-600 dark:text-amber-400")}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>{t("devices")}</CardTitle></CardHeader>
          <CardContent className="space-y-2" id="today-devices">
            <p className="text-2xl font-semibold tabular-nums">{t("online", { on: b.devices.online, all: b.devices.total })}</p>
            {b.devices.offline.length > 0 && <p className="text-sm text-red-700 dark:text-red-300">{t("offline", { names: b.devices.offline.join(", ") })}</p>}
          </CardContent>
        </Card>
      </div>
      <Card>
        <CardHeader><CardTitle>{t("latest")}</CardTitle></CardHeader>
        <CardContent>
          {b.punches.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t("noPunches")}</p>
          ) : (
            <Table id="latest-punches">
              <TableHeader>
                <TableRow>
                  <TableHead>{t("time")}</TableHead>
                  <TableHead>{t("who")}</TableHead>
                  <TableHead>{t("way")}</TableHead>
                  <TableHead>{t("device")}</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {b.punches.map((p) => (
                  <TableRow key={p.id}>
                    <TableCell className="tabular-nums">{format.dateTime(p.at, { hour: "numeric", minute: "2-digit", second: "2-digit", timeZone: "Asia/Dhaka" })}</TableCell>
                    <TableCell>{p.who ? `${(bn ? p.who.nameBn : null) || p.who.nameEn} · ${t(p.who.staff ? "isStaff" : "isStudent")}` : <span className="text-muted-foreground">{t("unknown")}</span>}</TableCell>
                    <TableCell>{p.method ? tm(p.method) : "—"}</TableCell>
                    <TableCell>{p.device}</TableCell>
                    <TableCell>{p.who && !p.counted && <span className="text-xs text-amber-700 dark:text-amber-400">{t("notCounted")}</span>}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
