// /portal/leave — the chosen child's leave applications (T8.6). A guardian applies and can
// take a request back; a student logged in themselves only sees them.
import { Suspense } from "react";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { StudentLeaveForm } from "@/components/attendance/student-leave-form";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { addDays, toDhakaYmd } from "@/lib/dates";
import { can } from "@/server/auth/permissions";
import { applyChildLeaveAction, cancelChildLeaveAction } from "@/server/attendance/student-leave-actions";
import { canCancel, childLeaves, STUDENT_LEAVE_AHEAD_DAYS, STUDENT_LEAVE_PAST_DAYS } from "@/server/attendance/student-leave";
import { requirePortal } from "@/server/portal/children";
import { RowActionButton } from "@/app/admin/academic/_components/row-action-button";
import { rangeText, StatusBadge } from "@/app/admin/leave/_components/leave-bits";
import { NoChild } from "../_components/no-child";

export default function PortalLeavePage() {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full" />}>
      <Leave />
    </Suspense>
  );
}

async function Leave() {
  const p = await requirePortal("attendance");
  if (!p.child) return <NoChild />;
  await connection(); // "today"
  const t = await getTranslations("studentLeave");
  const tl = await getTranslations("leave");
  const today = toDhakaYmd(new Date());
  const rows = await childLeaves(p.sdb, p.child.studentId);
  const guardian = can(p.user.roles, "portal.leave");

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold">{t("portalTitle")}</h1>
        <p className="text-sm text-muted-foreground">{guardian ? t("portalHint", { past: STUDENT_LEAVE_PAST_DAYS }) : t("portalHintStudent")}</p>
      </div>
      {guardian && p.child.enrollmentId && (
        <Card id="child-leave-apply">
          <CardHeader>
            <CardTitle className="text-base">{t("applyTitle")}</CardTitle>
            <CardDescription>{t("applyHint")}</CardDescription>
          </CardHeader>
          <CardContent>
            <StudentLeaveForm action={applyChildLeaveAction} minDate={addDays(today, -STUDENT_LEAVE_PAST_DAYS)} maxDate={addDays(today, STUDENT_LEAVE_AHEAD_DAYS)} />
          </CardContent>
        </Card>
      )}
      {rows.length === 0 ? (
        <p className="rounded-md border p-6 text-center text-sm text-muted-foreground">{tl("noRequests")}</p>
      ) : (
        <ul id="child-leaves" className="divide-y rounded-md border">
          {await Promise.all(
            rows.map(async (r) => (
              <li key={r.id} data-request={r.id} data-status={r.status} className="space-y-1 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium">{await rangeText(r.from, r.to)}</span>
                  <span className="flex items-center gap-2 text-sm">
                    {t("daysN", { n: r.days })}
                    <StatusBadge status={r.status} />
                  </span>
                </div>
                <p className="text-sm text-muted-foreground">{r.reason}</p>
                {r.note && <p className="text-sm">{t("noteFromSchool", { note: r.note })}</p>}
                {guardian && canCancel(r, today) && (
                  <RowActionButton action={cancelChildLeaveAction} fields={{ id: r.id }} label={tl("cancel")} confirmLabel={tl("cancelConfirm")} variant="outline" errors="leave.errors" />
                )}
              </li>
            )),
          )}
        </ul>
      )}
    </div>
  );
}
