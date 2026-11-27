// /super/help/7 — one school's help request (T6.16): the request, the answers, an answer with the
// status, the PDF record, and a link to the school's users.
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ArrowLeft } from "lucide-react";
import { ReplyForm } from "@/components/help/help-forms";
import { HelpThread } from "@/components/help/help-thread";
import { Skeleton } from "@/components/ui/skeleton";
import { requirePermission } from "@/server/auth/dal";
import { anyHelp, toRecord } from "@/server/help/help";
import { answerHelpAction } from "@/server/help/help-actions";

type Params = Promise<{ id: string }>;

export default function SuperHelpRequestPage({ params }: { params: Params }) {
  return (
    <div className="max-w-3xl space-y-4">
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <Request params={params} />
      </Suspense>
    </div>
  );
}

async function Request({ params }: { params: Params }) {
  await requirePermission("super.manage");
  const t = await getTranslations("help");
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id < 1) notFound();
  const r = await anyHelp(id);
  if (!r) notFound();
  return (
    <>
      <Link href="/super/help" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:underline">
        <ArrowLeft className="size-4" />
        {t("superTitle")}
      </Link>
      <h1 className="text-xl font-semibold">{r.subject}</h1>
      <p className="text-sm">
        <Link href={`/super/schools/${r.schoolId}`} className="hover:underline">{r.school.nameBn} ({r.school.code})</Link>
        {" · "}
        <Link href={`/super/schools/${r.schoolId}/users`} className="text-muted-foreground hover:underline">{t("schoolUsers")}</Link>
      </p>
      <HelpThread record={toRecord(r)} pdfHref={`/super/help/${r.id}/pdf`} />
      <ReplyForm action={answerHelpAction} id={r.id} status={r.status} />
    </>
  );
}
