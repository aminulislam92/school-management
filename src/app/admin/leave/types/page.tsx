// /admin/leave/types — the kinds of leave and their yearly quota (admin, T8).
import { Suspense } from "react";
import Link from "next/link";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { getSchoolDb } from "@/lib/tenant";
import { requirePermission } from "@/server/auth/dal";
import { deleteLeaveTypeAction, saveLeaveTypeAction, setLeaveTypeActiveAction } from "@/server/staff/leave-actions";
import { listLeaveTypes } from "@/server/staff/leave";
import { RowActionButton } from "../../academic/_components/row-action-button";
import { LeaveTabs } from "../_components/leave-bits";
import { LeaveTypeForm } from "./leave-type-form";

export default function LeaveTypesPage() {
  return (
    <Suspense fallback={<Skeleton className="h-80 w-full max-w-5xl" />}>
      <LeaveTypes />
    </Suspense>
  );
}

async function LeaveTypes() {
  await requirePermission("leave.approve");
  const t = await getTranslations("leave");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  const { sdb } = await getSchoolDb();
  const rows = await listLeaveTypes(sdb);

  return (
    <div className="max-w-5xl space-y-6">
      <LeaveTabs admin />
      <div>
        <h1 className="text-2xl font-semibold">{t("typesTitle")}</h1>
        <p className="text-sm text-muted-foreground">{t("typesHint")}</p>
      </div>
      <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
        <div className="overflow-x-auto rounded-md border">
          <Table id="leave-types">
            <TableHeader>
              <TableRow>
                <TableHead>{t("type")}</TableHead>
                <TableHead className="text-right">{t("daysPerYear")}</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={r.id} data-leave-type={r.nameEn} className={r.isActive ? undefined : "text-muted-foreground"}>
                  <TableCell>
                    <span className="font-medium">{bn ? r.nameBn : r.nameEn}</span>
                    <span className="ml-2 text-xs text-muted-foreground">{bn ? r.nameEn : r.nameBn}</span>
                    {!r.isActive && (
                      <Badge variant="outline" className="ml-2">
                        {t("off")}
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {r.daysPerYear === null ? t("noLimit") : format.number(r.daysPerYear)}
                    {r.prorateFirstYear && r.daysPerYear !== null && <span className="block text-xs text-muted-foreground">{t("prorateShort")}</span>}
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-wrap items-center justify-end gap-1">
                      <Link href={`/admin/leave/types/${r.id}/edit`} className={buttonVariants({ variant: "ghost", size: "sm" })}>
                        {t("edit")}
                      </Link>
                      {r.isActive ? (
                        <RowActionButton key="off" action={setLeaveTypeActiveAction} fields={{ id: r.id, active: "0" }} label={t("deactivate")} errors="leave.errors" />
                      ) : (
                        <RowActionButton key="on" action={setLeaveTypeActiveAction} fields={{ id: r.id, active: "1" }} label={t("activate")} errors="leave.errors" />
                      )}
                      {!r.used && <RowActionButton action={deleteLeaveTypeAction} fields={{ id: r.id }} label={t("delete")} confirmLabel={t("confirmDelete")} errors="leave.errors" />}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
        <Card>
          <CardHeader>
            <CardTitle>{t("addType")}</CardTitle>
            <CardDescription>{t("addTypeHint")}</CardDescription>
          </CardHeader>
          <CardContent>
            <LeaveTypeForm action={saveLeaveTypeAction.bind(null, null)} initial={{ nameBn: "", nameEn: "", daysPerYear: "", sortOrder: "" }} submitLabel={t("add")} />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
