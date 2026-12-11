// /admin/time-attendance/students?section=12&date=2026-12-01 — one section's day from the machines
// (T23.7): roll, name, PIN, in, out, status, and whether the machine or the teacher set it.
import { Suspense } from "react";
import { connection } from "next/server";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { isYmd, toDhakaYmd } from "@/lib/dates";
import { getSchoolDb } from "@/lib/tenant";
import { requirePermission } from "@/server/auth/dal";
import { sectionDay } from "@/server/time-attendance/reports";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export default async function StudentDaysPage({ searchParams }: { searchParams: SearchParams }) {
  const t = await getTranslations("timeAttendance.studentsDay");
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("hint")}</p>
      </div>
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <Day searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Day({ searchParams }: { searchParams: SearchParams }) {
  await requirePermission("timeAttendance.setup");
  await connection();
  const t = await getTranslations("timeAttendance.studentsDay");
  const ts = await getTranslations("staffAttendance.status");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  const today = toDhakaYmd(new Date());
  const sp = await searchParams;
  const date = isYmd(one(sp.date)) && one(sp.date) <= today ? one(sp.date) : today;
  const { sdb } = await getSchoolDb();
  const sections = await sdb.section.findMany({
    where: { isActive: true, class: { isActive: true } },
    orderBy: [{ class: { order: "asc" } }, { shift: "asc" }, { name: "asc" }],
    select: { id: true, name: true, class: { select: { nameBn: true, nameEn: true } } },
  });
  const sectionId = Number(one(sp.section)) || sections[0]?.id || 0;
  const section = sections.find((s) => s.id === sectionId) ?? null;
  const rows = section ? await sectionDay(sdb, section.id, date) : [];
  const time = (d: Date | null) => (d ? format.dateTime(d, { hour: "numeric", minute: "2-digit", timeZone: "Asia/Dhaka" }) : "—");

  return (
    <div className="space-y-4">
      <form action="/admin/time-attendance/students" className="flex flex-wrap items-end gap-3 print:hidden">
        <label className="space-y-1 text-sm">
          <span className="block">{t("section")}</span>
          <select name="section" defaultValue={section?.id ?? ""} className="h-9 rounded-md border bg-background px-2 text-sm">
            {sections.map((s) => <option key={s.id} value={s.id}>{(bn ? s.class.nameBn : s.class.nameEn)} · {s.name}</option>)}
          </select>
        </label>
        <label className="space-y-1 text-sm">
          <span className="block">{t("date")}</span>
          <Input type="date" name="date" defaultValue={date} max={today} className="w-auto" />
        </label>
        <Button type="submit" variant="outline">{t("show")}</Button>
      </form>
      {!section ? (
        <p className="rounded-md border p-6 text-center text-sm text-muted-foreground">{t("noSections")}</p>
      ) : (
        <>
          <p className="text-sm text-muted-foreground" id="section-counts">
            {t("counts", { in: rows.filter((r) => r.day?.inAt).length, all: rows.length, late: rows.filter((r) => r.day?.status === "LATE").length })}
          </p>
          <div className="rounded-md border">
            <Table id="section-day">
              <TableHeader>
                <TableRow>
                  <TableHead className="w-12">{t("roll")}</TableHead>
                  <TableHead>{t("name")}</TableHead>
                  <TableHead>PIN</TableHead>
                  <TableHead>{t("in")}</TableHead>
                  <TableHead>{t("out")}</TableHead>
                  <TableHead>{t("status")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((r) => (
                  <TableRow key={r.enrollmentId}>
                    <TableCell className="tabular-nums">{format.number(r.roll)}</TableCell>
                    <TableCell>{bn ? r.nameBn : r.nameEn}</TableCell>
                    <TableCell className="tabular-nums text-muted-foreground">{r.pin ?? "—"}</TableCell>
                    <TableCell className="tabular-nums">{time(r.day?.inAt ?? null)}</TableCell>
                    <TableCell className="tabular-nums">{time(r.day?.outAt ?? null)}</TableCell>
                    <TableCell>
                      {r.day ? (
                        <>
                          <Badge variant="outline">{ts(r.day.status)}</Badge>
                          {r.day.source === "MANUAL" && <span className="ml-2 text-xs text-muted-foreground">{t("byTeacher")}</span>}
                        </>
                      ) : <span className="text-sm text-muted-foreground">{t("noPunch")}</span>}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </>
      )}
    </div>
  );
}
