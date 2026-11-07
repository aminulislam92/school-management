// /admin/notices/new — write a notice (saved as a draft; publish it from its own page).
import { Suspense } from "react";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { ArrowLeft } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { getSchoolDb } from "@/lib/tenant";
import { requirePermission } from "@/server/auth/dal";
import { saveNoticeAction } from "@/server/notices/notice-actions";
import { noticeTargets } from "@/server/notices/notices";
import { NoticeForm } from "../_components/notice-form";

export default async function NewNoticePage() {
  const t = await getTranslations("notices");
  return (
    <div className="max-w-3xl space-y-4">
      <Link href="/admin/notices" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" />{t("back")}</Link>
      <h1 className="text-2xl font-semibold">{t("new")}</h1>
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <Form />
      </Suspense>
    </div>
  );
}

async function Form() {
  await requirePermission("notice.manage");
  const { sdb } = await getSchoolDb();
  const bn = (await getLocale()) === "bn";
  const targets = await noticeTargets(sdb);
  return (
    <Card>
      <CardContent className="pt-6">
        <NoticeForm
          action={saveNoticeAction.bind(null, null)}
          targets={targets.map((c) => ({ id: c.id, name: bn ? c.nameBn : c.nameEn, sections: c.sections }))}
          initial={{ title: "", body: "", audience: "ALL", classId: "", sectionId: "", onWebsite: "" }}
        />
      </CardContent>
    </Card>
  );
}
