// /admin/student-leave?status=PENDING&section=5&year=2026 — students' leave applications (T8.6).
// The class teacher sees their own sections, the admin every section: approve or decline,
// take an approved one back, write one for a guardian (by the student's ID).
import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import type { LeaveStatus } from "@prisma/client";
import { Button } from "@/components/ui/button";
import { StudentLeaveForm } from "@/components/attendance/student-leave-form";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { addDays, toDhakaYmd } from "@/lib/dates";
import { getSchoolDb } from "@/lib/tenant";
import { requirePermission } from "@/server/auth/dal";
import { applyForStudentAction, decideStudentLeaveAction, revokeStudentLeaveAction } from "@/server/attendance/student-leave-actions";
import { deciderSectionList, deciderSections, STUDENT_LEAVE_AHEAD_DAYS, studentLeaveList } from "@/server/attendance/student-leave";
import { LEAVE_STATUSES } from "@/server/staff/leave-schema";
import { DecideForm, RevokeForm } from "../leave/_components/decide-form";
import { rangeText, StatusBadge } from "../leave/_components/leave-bits";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

const selectClass =
  "h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";

export default function StudentLeavePage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full max-w-6xl" />}>
      <StudentLeave searchParams={searchParams} />
    </Suspense>
  );
}

async function StudentLeave({ searchParams }: { searchParams: SearchParams }) {
  const user = await requirePermission("studentLeave.decide");
  await connection(); // "today"
  const t = await getTranslations("studentLeave");
  const tl = await getTranslations("leave");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  const { sdb } = await getSchoolDb();
  const sp = await searchParams;
  const today = toDhakaYmd(new Date());
  const thisYear = Number(today.slice(0, 4));
  const st = one(sp.status);
  const status: LeaveStatus | "ALL" = st === "ALL" || (LEAVE_STATUSES as readonly string[]).includes(st) ? (st as LeaveStatus | "ALL") : "PENDING";
  const sectionId = Number(one(sp.section)) || null;
  const asked = Number(one(sp.year));
  const year = Number.isInteger(asked) && asked >= 2000 && asked <= thisYear + 1 ? asked : thisYear;

  const sections = await deciderSections(sdb, user);
  const [rows, sectionList] = await Promise.all([studentLeaveList(sdb, sections, { status, sectionId, year }), deciderSectionList(sdb, sections)]);
  const name = (x: { nameBn: string | null; nameEn: string }) => (bn ? x.nameBn || x.nameEn : x.nameEn);
  const who = (u: { phone: string | null; email: string | null; staff: { nameBn: string | null; nameEn: string } | null; guardian: { name: string } | null } | null) =>
    u ? (u.staff ? name(u.staff) : u.guardian ? u.guardian.name : (u.phone ?? u.email ?? "")) : "";
  const years = [thisYear + 1, thisYear, thisYear - 1, thisYear - 2];

  return (
    <div className="max-w-6xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{sections === null ? t("hintAdmin") : t("hintTeacher")}</p>
      </div>

      {sections !== null && sections.size === 0 ? (
        <p id="no-sections" className="rounded-md border p-6 text-sm text-muted-foreground">
          {t("noSections")}
        </p>
      ) : (
        <>
          <form action="/admin/student-leave" className="flex flex-wrap items-end gap-2" id="student-leave-filter">
            <label className="space-y-1 text-sm">
              <span className="block text-muted-foreground">{tl("statusLabel")}</span>
              <select name="status" defaultValue={status} className={selectClass}>
                {LEAVE_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {tl(`status.${s}`)}
                  </option>
                ))}
                <option value="ALL">{tl("all")}</option>
              </select>
            </label>
            <label className="space-y-1 text-sm">
              <span className="block text-muted-foreground">{t("section")}</span>
              <select name="section" defaultValue={sectionId ?? ""} className={selectClass}>
                <option value="">{t("allSections")}</option>
                {sectionList.map((s) => (
                  <option key={s.id} value={s.id}>
                    {name(s.class)} — {s.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1 text-sm">
              <span className="block text-muted-foreground">{tl("year")}</span>
              <select name="year" defaultValue={year} className={selectClass} disabled={status === "PENDING"}>
                {years.map((y) => (
                  <option key={y} value={y}>
                    {format.number(y, { useGrouping: false })}
                  </option>
                ))}
              </select>
            </label>
            <Button type="submit" size="sm" variant="outline">
              {tl("show")}
            </Button>
          </form>

          <div className="grid gap-6 xl:grid-cols-[1fr_22rem]">
            <div className="overflow-x-auto rounded-md border">
              {rows.length === 0 ? (
                <p id="no-requests" className="p-6 text-center text-sm text-muted-foreground">
                  {status === "PENDING" ? tl("nothingWaiting") : tl("noRequests")}
                </p>
              ) : (
                <Table id="student-leave-requests">
                  <TableHeader>
                    <TableRow>
                      <TableHead>{t("student")}</TableHead>
                      <TableHead>{tl("dates")}</TableHead>
                      <TableHead>{tl("reason")}</TableHead>
                      <TableHead className="text-right">{tl("days")}</TableHead>
                      <TableHead>{tl("statusLabel")}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {await Promise.all(
                      rows.map(async (r) => (
                        <TableRow key={r.id} data-request={r.id} data-status={r.status} className="align-top">
                          <TableCell>
                            <Link href={`/admin/students/${r.enrollment.student.id}`} className="font-medium hover:underline">
                              {name(r.enrollment.student)}
                            </Link>
                            <p className="text-xs text-muted-foreground">
                              {t("classRoll", { class: name(r.enrollment.section.class), section: r.enrollment.section.name, roll: r.enrollment.roll })}
                            </p>
                          </TableCell>
                          <TableCell className="whitespace-nowrap">{await rangeText(r.from, r.to)}</TableCell>
                          <TableCell>
                            <p className="max-w-72 text-sm">{r.reason}</p>
                            <p className="text-xs text-muted-foreground">{t("appliedBy", { name: who(r.requestedBy) })}</p>
                          </TableCell>
                          <TableCell className="text-right tabular-nums">{format.number(r.days)}</TableCell>
                          <TableCell className="space-y-2">
                            <StatusBadge status={r.status} />
                            {r.note && <p className="max-w-56 text-xs text-muted-foreground">{r.note}</p>}
                            {r.decidedBy && r.status !== "PENDING" && <p className="text-xs text-muted-foreground">{tl("decidedBy", { name: who(r.decidedBy) })}</p>}
                            {r.status === "PENDING" && <DecideForm action={decideStudentLeaveAction.bind(null, r.id)} idPrefix={`s${r.id}`} />}
                            {r.status === "APPROVED" && <RevokeForm action={revokeStudentLeaveAction} id={r.id} idPrefix={`s${r.id}`} />}
                          </TableCell>
                        </TableRow>
                      )),
                    )}
                  </TableBody>
                </Table>
              )}
            </div>
            <Card>
              <CardHeader>
                <CardTitle>{t("forTitle")}</CardTitle>
                <CardDescription>{t("forHint")}</CardDescription>
              </CardHeader>
              <CardContent>
                <StudentLeaveForm action={applyForStudentAction} office maxDate={addDays(today, STUDENT_LEAVE_AHEAD_DAYS)} />
              </CardContent>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
