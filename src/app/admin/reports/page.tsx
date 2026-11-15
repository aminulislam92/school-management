// /admin/reports — every report and list in one place (US-10.2, T5.19). Each card opens its
// page (where the filters are); lists that make sense whole download from here too. Only
// what this user may see is shown — the export route checks the permission again.
import { Suspense } from "react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { ArrowRight } from "lucide-react";
import { ExportLinks } from "@/components/export-links";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { requirePermission } from "@/server/auth/dal";
import { can, type Permission } from "@/server/auth/permissions";
import { schoolFeatures } from "@/server/school/plan-access";
import { featureFor } from "@/server/services/plan-features";
import type { PlanFeature } from "@/server/super/plan-schema";

type Format = "excel" | "pdf" | "print";
type Report = {
  key: string; // under "reportsHub.items"
  href: string;
  permission: Permission;
  formats: Format[];
  download?: string; // a REPORTS key: the whole list downloads from this card
  feature?: PlanFeature; // the plan module, when the permission doesn't say (T6.6)
};

const GROUPS: { key: string; items: Report[] }[] = [
  {
    key: "people",
    items: [
      { key: "students", href: "/admin/students", permission: "student.read", formats: ["excel", "pdf"], download: "students" },
      { key: "guardians", href: "/admin/guardians", permission: "student.write", formats: ["excel", "pdf"], download: "guardians" },
      { key: "staff", href: "/admin/staff", permission: "staff.manage", formats: ["excel", "pdf"], download: "staff" },
      { key: "subjectList", href: "/admin/students/subjects", permission: "student.read", formats: ["excel"] },
      { key: "idCards", href: "/admin/students/id-cards", permission: "certificate.print", formats: ["pdf"], feature: "certificates" },
    ],
  },
  {
    key: "attendance",
    items: [
      { key: "attendanceMonth", href: "/admin/attendance/report", permission: "attendance.report", formats: ["excel", "pdf", "print"] },
      { key: "staffAttendance", href: "/admin/staff/attendance?view=month", permission: "staff.manage", formats: ["excel", "pdf"], download: "staff-attendance", feature: "attendance" },
    ],
  },
  {
    key: "money",
    items: [
      { key: "collection", href: "/admin/fees/reports", permission: "report.finance", formats: ["excel", "pdf", "print"] },
      { key: "dues", href: "/admin/fees/reports?view=dues", permission: "report.finance", formats: ["excel", "pdf", "print"], download: "fee-dues" },
      { key: "lateFees", href: "/admin/fees/reports?view=late", permission: "report.finance", formats: ["excel", "pdf", "print"] },
      { key: "receipts", href: "/admin/fees/payments", permission: "fee.collect", formats: ["pdf"] },
      { key: "expenses", href: "/admin/expenses", permission: "expense.manage", formats: ["excel", "pdf", "print"], download: "expenses" },
    ],
  },
  {
    key: "results",
    items: [
      { key: "resultSheets", href: "/admin/results", permission: "result.review", formats: ["excel", "pdf"] },
      { key: "marksheets", href: "/admin/results", permission: "result.review", formats: ["pdf"] },
      { key: "admitCards", href: "/admin/exams", permission: "exam.manage", formats: ["pdf"], feature: "exams" },
    ],
  },
  {
    key: "oversight",
    items: [
      { key: "smsLog", href: "/admin/sms/logs", permission: "sms.send", formats: ["excel", "pdf"], download: "sms-log" },
      { key: "auditLog", href: "/admin/audit-logs", permission: "audit.read", formats: ["excel", "pdf"], download: "audit-log" },
    ],
  },
];

export default async function ReportsPage() {
  const t = await getTranslations("reportsHub");
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("hint")}</p>
      </div>
      <Suspense fallback={<Skeleton className="h-96 w-full max-w-6xl" />}>
        <Hub />
      </Suspense>
    </div>
  );
}

async function Hub() {
  const user = await requirePermission("student.read"); // every staff role
  const t = await getTranslations("reportsHub");
  // what this role may see, and only modules in the school's plan (T6.6)
  const features = user.schoolId === null ? null : await schoolFeatures(user.schoolId);
  const inPlan = (r: Report) => [featureFor(r.permission), r.feature ?? null].every((f) => !f || !features || features.has(f));
  const groups = GROUPS.map((g) => ({ ...g, items: g.items.filter((r) => can(user.roles, r.permission) && inPlan(r)) })).filter((g) => g.items.length > 0);

  return (
    <div className="max-w-6xl space-y-8">
      {groups.map((g) => (
        <section key={g.key} aria-labelledby={`group-${g.key}`} className="space-y-3">
          <h2 id={`group-${g.key}`} className="text-sm font-medium uppercase tracking-wide text-muted-foreground">{t(`groups.${g.key}`)}</h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {g.items.map((r) => (
              <Card key={r.key} id={`report-${r.key}`} className="flex flex-col">
                <CardHeader>
                  <CardTitle className="text-base">{t(`items.${r.key}.title`)}</CardTitle>
                  <CardDescription>{t(`items.${r.key}.text`)}</CardDescription>
                </CardHeader>
                <CardContent className="mt-auto space-y-3">
                  <div className="flex flex-wrap gap-1">
                    {r.formats.map((f) => <Badge key={f} variant="secondary">{t(`formats.${f}`)}</Badge>)}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Link href={r.href} className={buttonVariants({ size: "sm" })}>
                      {t("open")}
                      <ArrowRight className="size-4" />
                    </Link>
                    {r.download && <ExportLinks report={r.download} idPrefix={`hub-${r.key}`} />}
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </section>
      ))}
      <p className="text-xs text-muted-foreground">{t("note")}</p>
    </div>
  );
}
