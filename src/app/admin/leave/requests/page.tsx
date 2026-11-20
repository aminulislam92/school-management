// /admin/leave/requests?status=PENDING&staff=12&year=2026 — every staff member's leave (admin, T8):
// approve or decline the waiting ones, take an approved one back, apply for someone.
import { Suspense } from "react";
import { connection } from "next/server";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { AlertTriangle } from "lucide-react";
import type { LeaveStatus } from "@prisma/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { addDays, toDhakaYmd } from "@/lib/dates";
import { getSchoolDb } from "@/lib/tenant";
import { requirePermission } from "@/server/auth/dal";
import { applyForStaffAction, decideLeaveAction, revokeLeaveAction } from "@/server/staff/leave-actions";
import { activeStaff, LEAVE_AHEAD_DAYS, LEAVE_STATUSES, leaveRequestList, listLeaveTypes } from "@/server/staff/leave";
import { DecideForm, RevokeForm } from "../_components/decide-form";
import { LeaveForm } from "../_components/leave-form";
import { LeaveTabs, rangeText, StatusBadge } from "../_components/leave-bits";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

const selectClass =
  "h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";

export default function LeaveRequestsPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full max-w-6xl" />}>
      <LeaveRequests searchParams={searchParams} />
    </Suspense>
  );
}

async function LeaveRequests({ searchParams }: { searchParams: SearchParams }) {
  await requirePermission("leave.approve");
  await connection(); // "today"
  const t = await getTranslations("leave");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  const { sdb } = await getSchoolDb();
  const sp = await searchParams;
  const today = toDhakaYmd(new Date());
  const thisYear = Number(today.slice(0, 4));
  const st = one(sp.status);
  const status: LeaveStatus | "ALL" = st === "ALL" || (LEAVE_STATUSES as readonly string[]).includes(st) ? (st as LeaveStatus | "ALL") : "PENDING";
  const staffId = Number(one(sp.staff)) || null;
  const asked = Number(one(sp.year));
  const year = Number.isInteger(asked) && asked >= 2000 && asked <= thisYear + 1 ? asked : thisYear;

  const [rows, staff, types] = await Promise.all([leaveRequestList(sdb, { status, staffId, year }), activeStaff(sdb), listLeaveTypes(sdb, true)]);
  const name = (x: { nameBn: string | null; nameEn: string }) => (bn ? x.nameBn || x.nameEn : x.nameEn);
  const who = (u: { phone: string | null; email: string | null; staff: { nameBn: string | null; nameEn: string } | null } | null) => (u ? (u.staff ? name(u.staff) : (u.phone ?? u.email ?? "")) : "");
  const years = [thisYear + 1, thisYear, thisYear - 1, thisYear - 2];

  return (
    <div className="max-w-6xl space-y-6">
      <LeaveTabs admin />
      <div>
        <h1 className="text-2xl font-semibold">{t("requestsTitle")}</h1>
        <p className="text-sm text-muted-foreground">{t("requestsHint")}</p>
      </div>

      <form action="/admin/leave/requests" className="flex flex-wrap items-end gap-2" id="leave-filter">
        <label className="space-y-1 text-sm">
          <span className="block text-muted-foreground">{t("statusLabel")}</span>
          <select name="status" defaultValue={status} className={selectClass}>
            {LEAVE_STATUSES.map((s) => (
              <option key={s} value={s}>
                {t(`status.${s}`)}
              </option>
            ))}
            <option value="ALL">{t("all")}</option>
          </select>
        </label>
        <label className="space-y-1 text-sm">
          <span className="block text-muted-foreground">{t("staff")}</span>
          <select name="staff" defaultValue={staffId ?? ""} className={selectClass}>
            <option value="">{t("everyone")}</option>
            {staff.map((s) => (
              <option key={s.id} value={s.id}>
                {name(s)}
              </option>
            ))}
          </select>
        </label>
        <label className="space-y-1 text-sm">
          <span className="block text-muted-foreground">{t("year")}</span>
          <select name="year" defaultValue={year} className={selectClass} disabled={status === "PENDING"}>
            {years.map((y) => (
              <option key={y} value={y}>
                {format.number(y, { useGrouping: false })}
              </option>
            ))}
          </select>
        </label>
        <Button type="submit" size="sm" variant="outline">
          {t("show")}
        </Button>
      </form>

      <div className="grid gap-6 xl:grid-cols-[1fr_22rem]">
        <div className="overflow-x-auto rounded-md border">
          {rows.length === 0 ? (
            <p id="no-requests" className="p-6 text-center text-sm text-muted-foreground">
              {status === "PENDING" ? t("nothingWaiting") : t("noRequests")}
            </p>
          ) : (
            <Table id="leave-requests">
              <TableHeader>
                <TableRow>
                  <TableHead>{t("staff")}</TableHead>
                  <TableHead>{t("dates")}</TableHead>
                  <TableHead>{t("type")}</TableHead>
                  <TableHead className="text-right">{t("days")}</TableHead>
                  <TableHead>{t("statusLabel")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {await Promise.all(
                  rows.map(async (r) => (
                    <TableRow key={r.id} data-request={r.id} data-status={r.status} className="align-top">
                      <TableCell>
                        <span className="font-medium">{name(r.staff)}</span>
                        <p className="text-xs text-muted-foreground">{r.staff.designation}</p>
                      </TableCell>
                      <TableCell className="whitespace-nowrap">{await rangeText(r.from, r.to)}</TableCell>
                      <TableCell>
                        {bn ? r.type.nameBn : r.type.nameEn}
                        <p className="max-w-72 text-xs text-muted-foreground">{r.reason}</p>
                        {r.requestedById !== r.staff.userId && <p className="text-xs text-muted-foreground">{t("appliedBy", { name: who(r.requestedBy) })}</p>}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">{format.number(r.days)}</TableCell>
                      <TableCell className="space-y-2">
                        <StatusBadge status={r.status} />
                        {r.over > 0 && (
                          <p className="flex items-center gap-1 text-xs text-amber-700 dark:text-amber-400">
                            <AlertTriangle className="size-3.5" />
                            {t("overQuota", { n: r.over })}
                          </p>
                        )}
                        {r.note && <p className="max-w-56 text-xs text-muted-foreground">{r.note}</p>}
                        {r.decidedBy && r.status !== "PENDING" && <p className="text-xs text-muted-foreground">{t("decidedBy", { name: who(r.decidedBy) })}</p>}
                        {r.status === "PENDING" && <DecideForm action={decideLeaveAction.bind(null, r.id)} idPrefix={`r${r.id}`} />}
                        {r.status === "APPROVED" && <RevokeForm action={revokeLeaveAction} id={r.id} idPrefix={`r${r.id}`} />}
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
            <LeaveForm
              action={applyForStaffAction}
              idPrefix="leave-for"
              staff={staff.map((s) => ({ id: s.id, label: `${name(s)} — ${s.designation}` }))}
              types={types.map((ty) => ({ id: ty.id, label: bn ? ty.nameBn : ty.nameEn }))}
              maxDate={addDays(today, LEAVE_AHEAD_DAYS)}
            />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
