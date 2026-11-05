// /admin/exams/new — make an exam (ADMIN, US-7.1). Its subjects come from academic setup.
import { Suspense } from "react";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { ArrowLeft } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { getSchoolDb } from "@/lib/tenant";
import { requirePermission } from "@/server/auth/dal";
import { saveExamAction } from "@/server/exams/exam-actions";
import { ExamForm } from "../_components/exam-form";
import { examFormOptions } from "../_components/exam-options";

export default function NewExamPage() {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full max-w-2xl" />}>
      <NewExam />
    </Suspense>
  );
}

async function NewExam() {
  await requirePermission("exam.manage");
  const t = await getTranslations("exams");
  const { sdb } = await getSchoolDb();
  const { sessions, classes } = await examFormOptions(sdb, (await getLocale()) === "bn");
  return (
    <div className="max-w-2xl space-y-4">
      <Link href="/admin/exams" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" />
        {t("back")}
      </Link>
      <div>
        <h1 className="text-2xl font-semibold">{t("new")}</h1>
        <p className="text-sm text-muted-foreground">{t("newHint")}</p>
      </div>
      {sessions.length === 0 ? (
        <p className="rounded-md border p-6 text-center text-sm text-muted-foreground">{t("noSessions")}</p>
      ) : (
        <Card>
          <CardContent className="pt-6">
            <ExamForm
              action={saveExamAction.bind(null, null)}
              sessions={sessions}
              classes={classes}
              editing={false}
              initial={{ sessionId: String(sessions[0].id), name: "", type: "HALF_YEARLY", startDate: "", endDate: "", classIds: [] }}
            />
          </CardContent>
        </Card>
      )}
    </div>
  );
}
