// /admin/marks — "Marks entry" in the menu: the current session's exams this user has marks
// to enter in (a teacher: only exams with their subjects). Each opens /admin/exams/[id]/marks.
import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { getFormatter, getTranslations } from "next-intl/server";
import { Clock, Lock } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { getSchoolDb } from "@/lib/tenant";
import { requirePermission } from "@/server/auth/dal";
import { myMarkSheets } from "@/server/exams/marks";

export default async function MarksHomePage() {
  const t = await getTranslations("marks");
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">{t("homeTitle")}</h1>
        <p className="text-sm text-muted-foreground">{t("homeHint")}</p>
      </div>
      <Suspense fallback={<Skeleton className="h-48 w-full max-w-3xl" />}>
        <MarksHome />
      </Suspense>
    </div>
  );
}

async function MarksHome() {
  const user = await requirePermission("marks.enter");
  const t = await getTranslations("marks");
  const { sdb } = await getSchoolDb();
  const exams = await sdb.exam.findMany({ where: { session: { isCurrent: true } }, orderBy: [{ startDate: "desc" }, { id: "desc" }], select: { id: true } });
  const lists = (await Promise.all(exams.map((e) => myMarkSheets(sdb, user, e.id)))).filter((x) => x && x.sheets.length > 0);
  await connection();
  const now = new Date();
  const format = await getFormatter();
  const when = (d: Date) => format.dateTime(d, { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Dhaka" });
  if (lists.length === 0) return <p id="no-exams" className="max-w-3xl rounded-md border p-6 text-center text-sm text-muted-foreground">{t("noExams")}</p>;
  return (
    <ul className="max-w-3xl divide-y rounded-md border" id="exam-list">
      {lists.map((l) => (
        <li key={l!.exam.id}>
          <Link href={`/admin/exams/${l!.exam.id}/marks`} className="flex flex-wrap items-center gap-3 px-4 py-3 hover:bg-muted/50">
            <span className="font-medium">{l!.exam.name}</span>
            <span className="text-sm text-muted-foreground">{l!.exam.session}</span>
            {l!.exam.marksLocked ? (
              <Badge variant="secondary">
                <Lock className="size-3" />
                {t("locked")}
              </Badge>
            ) : l!.exam.marksDeadline ? (
              <Badge variant={now > l!.exam.marksDeadline ? "secondary" : "outline"} data-deadline>
                <Clock className="size-3" />
                {now > l!.exam.marksDeadline ? t("closedShort") : t("until", { time: when(l!.exam.marksDeadline) })}
              </Badge>
            ) : null}
            <span className="ml-auto text-sm text-muted-foreground">{t("sheetCount", { n: l!.sheets.length, done: l!.sheets.filter((s) => s.entered > 0).length })}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
