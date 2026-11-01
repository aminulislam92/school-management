import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { UserPlus } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { dateOnly } from "@/lib/dates";
import { getSchoolDb } from "@/lib/tenant";
import { requirePermission } from "@/server/auth/dal";
import { can } from "@/server/auth/permissions";
import { signedFileUrl } from "@/server/storage/signed-url";
import { recentAdmissions } from "@/server/students/admission";
import { StudentPhoto } from "./_components/student-photo";

// For now: the latest admissions. Search, filters and export come in T2.5.
export default function StudentsPage() {
  return (
    <div className="space-y-6">
      <Suspense fallback={<Skeleton className="h-72 w-full max-w-4xl" />}>
        <Students />
      </Suspense>
    </div>
  );
}

async function Students() {
  const user = await requirePermission("student.read");
  const t = await getTranslations("studentsPage");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  const canAdmit = can(user.roles, "student.write");

  const header = (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h1 className="text-2xl font-semibold">{t("title")}</h1>
      {canAdmit && (
        <Link href="/admin/students/new" className={buttonVariants()}>
          <UserPlus className="size-4" />
          {t("admit")}
        </Link>
      )}
    </div>
  );
  // Teachers may only see their own classes; that filter comes with the full list (T2.5).
  if (!canAdmit) return <div className="space-y-4">{header}<p className="text-sm text-muted-foreground">{t("comingSoon")}</p></div>;

  await connection(); // photo addresses depend on the current time
  const { sdb } = await getSchoolDb();
  const rows = await recentAdmissions(sdb);
  return (
    <div className="max-w-4xl space-y-4">
      {header}
      <p className="text-sm text-muted-foreground">{t("recentHint")}</p>
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("empty")}</p>
      ) : (
        <div className="overflow-x-auto rounded-md border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-12"><span className="sr-only">{t("photo")}</span></TableHead>
                <TableHead>{t("studentId")}</TableHead>
                <TableHead>{t("name")}</TableHead>
                <TableHead>{t("classSection")}</TableHead>
                <TableHead className="text-right">{t("roll")}</TableHead>
                <TableHead>{t("admittedOn")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((s) => (
                <TableRow key={s.id} data-student={s.studentCode}>
                  <TableCell className="py-1.5">
                    <StudentPhoto size="sm" studentId={s.id} name={bn ? s.nameBn : s.nameEn} url={signedFileUrl(s.photoUrl)} />
                  </TableCell>
                  <TableCell className="font-mono text-sm">{s.studentCode}</TableCell>
                  <TableCell>
                    <div className="font-medium">{bn ? s.nameBn : s.nameEn}</div>
                    <div className="text-xs text-muted-foreground">{bn ? s.nameEn : s.nameBn}</div>
                  </TableCell>
                  <TableCell className="text-sm">{s.now ? `${bn ? s.now.class.nameBn : s.now.class.nameEn} · ${s.now.section.name}` : "—"}</TableCell>
                  <TableCell className="text-right tabular-nums">{s.now ? format.number(s.now.roll) : "—"}</TableCell>
                  <TableCell className="text-sm">{format.dateTime(dateOnly(s.admissionDate), { dateStyle: "medium", timeZone: "UTC" })}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}
