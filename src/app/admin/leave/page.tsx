// /admin/leave?year=2026 — my leave (T8): what is left of each kind this year, my requests,
// and the form to apply. Every staff member; the admin also gets the other tabs.
import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { addDays, toDhakaYmd } from "@/lib/dates";
import { getSchoolDb } from "@/lib/tenant";
import { requirePermission } from "@/server/auth/dal";
import { can } from "@/server/auth/permissions";
import { applyLeaveAction, cancelLeaveAction } from "@/server/staff/leave-actions";
import { canCancel, LEAVE_AHEAD_DAYS, LEAVE_PAST_DAYS, myLeave, staffOfUser } from "@/server/staff/leave";
import { RowActionButton } from "../academic/_components/row-action-button";
import { LeaveForm } from "./_components/leave-form";
import { LeaveTabs, rangeText, StatusBadge } from "./_components/leave-bits";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export default function MyLeavePage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full max-w-5xl" />}>
      <MyLeave searchParams={searchParams} />
    </Suspense>
  );
}

async function MyLeave({ searchParams }: { searchParams: SearchParams }) {
  const user = await requirePermission("leave.apply");
  await connection(); // "today"
  const t = await getTranslations("leave");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  const { sdb } = await getSchoolDb();
  const today = toDhakaYmd(new Date());
  const thisYear = Number(today.slice(0, 4));
  const asked = Number(one((await searchParams).year));
  const year = Number.isInteger(asked) && asked >= 2000 && asked <= thisYear + 1 ? asked : thisYear;
  const admin = can(user.roles, "leave.approve");
  const me = await staffOfUser(sdb, user.id);

  const head = (
    <div className="space-y-4">
      <LeaveTabs admin={admin} />
      <div>
        <h1 className="text-2xl font-semibold">{t("mineTitle")}</h1>
        <p className="text-sm text-muted-foreground">{t("mineHint")}</p>
      </div>
    </div>
  );
  if (!me) {
    return (
      <div className="max-w-5xl space-y-6">
        {head}
        <p id="no-staff" className="rounded-md border p-6 text-sm text-muted-foreground">
          {t("noStaffRecord")}{" "}
          {admin && (
            <Link href="/admin/leave/requests" className="underline">
              {t("goRequests")}
            </Link>
          )}
        </p>
      </div>
    );
  }

  const m = await myLeave(sdb, me.id, year);
  const typeName = (x: { nameBn: string; nameEn: string }) => (bn ? x.nameBn : x.nameEn);
  const num = (n: number) => format.number(n);
  const yearHref = (y: number) => `/admin/leave?year=${y}`;

  return (
    <div className="max-w-5xl space-y-6">
      {head}
      <div className="flex items-center gap-2">
        <Link href={yearHref(year - 1)} aria-label={t("prevYear")} className={buttonVariants({ variant: "outline", size: "icon-sm" })}>
          <ChevronLeft className="size-4" />
        </Link>
        <span id="year" className="min-w-16 text-center font-medium tabular-nums">{format.number(year, { useGrouping: false })}</span>
        {year <= thisYear && (
          <Link href={yearHref(year + 1)} aria-label={t("nextYear")} className={buttonVariants({ variant: "outline", size: "icon-sm" })}>
            <ChevronRight className="size-4" />
          </Link>
        )}
        <Link href={`/admin/leave/register/${me.id}?year=${year}`} id="my-register" className={buttonVariants({ variant: "outline", size: "sm", className: "ml-auto" })}>
          {t("reg.open")}
        </Link>
      </div>

      <div id="balances" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {m.types.map((ty) => {
          const b = m.balances.find((x) => x.typeId === ty.id)!;
          return (
            <div key={ty.id} data-type={ty.nameEn} className="rounded-md border p-3">
              <p className="text-sm font-medium">{typeName(ty)}</p>
              {b.quota === null ? (
                <p className="text-2xl font-semibold tabular-nums">{t("takenN", { n: b.taken })}</p>
              ) : (
                <p className="text-2xl font-semibold tabular-nums">{t("leftOf", { left: b.left ?? 0, quota: b.quota })}</p>
              )}
              <p className="text-xs text-muted-foreground">
                {b.quota === null ? t("noLimit") : t("takenN", { n: b.taken })}
                {b.waiting > 0 && ` · ${t("waitingN", { n: b.waiting })}`}
              </p>
            </div>
          );
        })}
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
        <div className="overflow-x-auto rounded-md border">
          {m.requests.length === 0 ? (
            <p className="p-6 text-center text-sm text-muted-foreground">{t("noRequests")}</p>
          ) : (
            <Table id="my-requests">
              <TableHeader>
                <TableRow>
                  <TableHead>{t("dates")}</TableHead>
                  <TableHead>{t("type")}</TableHead>
                  <TableHead className="text-right">{t("days")}</TableHead>
                  <TableHead>{t("statusLabel")}</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {await Promise.all(
                  m.requests.map(async (r) => (
                    <TableRow key={r.id} data-request={r.id} data-status={r.status}>
                      <TableCell className="whitespace-nowrap">{await rangeText(r.from, r.to)}</TableCell>
                      <TableCell>
                        {typeName(r.type)}
                        <p className="max-w-64 truncate text-xs text-muted-foreground" title={r.reason}>
                          {r.reason}
                        </p>
                      </TableCell>
                      <TableCell className="text-right tabular-nums">{num(r.days)}</TableCell>
                      <TableCell>
                        <StatusBadge status={r.status} />
                        {r.note && <p className="max-w-48 text-xs text-muted-foreground">{r.note}</p>}
                      </TableCell>
                      <TableCell className="text-right">
                        {canCancel(r, today) && <RowActionButton action={cancelLeaveAction} fields={{ id: r.id }} label={t("cancel")} confirmLabel={t("cancelConfirm")} errors="leave.errors" />}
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
            <CardTitle>{t("applyTitle")}</CardTitle>
            <CardDescription>{t("applyHint", { past: LEAVE_PAST_DAYS })}</CardDescription>
          </CardHeader>
          <CardContent>
            <LeaveForm
              action={applyLeaveAction}
              types={m.types.filter((ty) => ty.isActive).map((ty) => ({ id: ty.id, label: typeName(ty) }))}
              minDate={addDays(today, -LEAVE_PAST_DAYS)}
              maxDate={addDays(today, LEAVE_AHEAD_DAYS)}
            />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
