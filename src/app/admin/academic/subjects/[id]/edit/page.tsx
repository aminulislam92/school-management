import { Suspense } from "react";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { getSchoolDb } from "@/lib/tenant";
import { requirePermission } from "@/server/auth/dal";
import { getSubject } from "@/server/academic/subjects";
import { saveOldSplitAction } from "@/server/academic/subject-actions";
import { readSplit } from "@/server/exams/irregular-schema";
import { EditSubjectForm } from "../../subject-form";
import { OldSplitForm } from "../../old-split-form";

type Params = Promise<{ id: string }>;

export default async function EditSubjectPage({ params }: { params: Params }) {
  const t = await getTranslations("subjectsPage");
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">{t("editTitle")}</h1>
      <Suspense fallback={<Skeleton className="h-72 max-w-md" />}>
        <EditSubject params={params} />
      </Suspense>
    </div>
  );
}

async function EditSubject({ params }: { params: Params }) {
  await requirePermission("academic.manage");
  const { sdb } = await getSchoolDb();
  const id = Number((await params).id);
  const s = Number.isInteger(id) && id > 0 ? await getSubject(sdb, id) : null; // through sdb: other schools' ids aren't found
  if (!s) notFound();
  const t = await getTranslations("subjectsPage");
  const single = !s.isCombined && !s.paperOfId;
  const old = readSplit(s.oldSplit);
  const oldInitial: Record<string, string> = old ? Object.fromEntries(Object.entries(old).map(([k, n]) => [k, String(n)])) : {};

  return (
    <div className="space-y-6">
      <Card className="max-w-md">
        <CardHeader>
          <CardTitle>
            <span className="font-mono">{s.code}</span> {s.nameBn}
          </CardTitle>
          <CardDescription>{s.isCombined ? t("editCombinedHint") : s.paperOfId ? t("editPaperHint") : t("editSingleHint")}</CardDescription>
        </CardHeader>
        <CardContent>
          <EditSubjectForm
            id={s.id}
            initial={{ nameBn: s.nameBn, nameEn: s.nameEn, code: s.code, religion: s.religion ?? "", stage: s.stage }}
            showCode={!s.isCombined}
            showReligion={single}
            showStage={!s.paperOfId}
          />
        </CardContent>
      </Card>
      {!s.isCombined && (
        <Card className="max-w-md" id="old-split">
          <CardHeader>
            <CardTitle className="text-base">{t("oldSplit.title")}</CardTitle>
            <CardDescription>{t("oldSplit.hint")}</CardDescription>
          </CardHeader>
          <CardContent>
            <OldSplitForm action={saveOldSplitAction.bind(null, s.id)} initial={oldInitial} />
          </CardContent>
        </Card>
      )}
    </div>
  );
}
