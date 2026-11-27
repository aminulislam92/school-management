// /admin/help/7 — one of this school's help requests (T6.16): the request, the answers, a reply
// (until it is closed), the PDF record.
import { Suspense } from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ArrowLeft } from "lucide-react";
import { ReplyForm } from "@/components/help/help-forms";
import { HelpThread } from "@/components/help/help-thread";
import { Skeleton } from "@/components/ui/skeleton";
import { getSchoolDb } from "@/lib/tenant";
import { requireUser } from "@/server/auth/dal";
import { can } from "@/server/auth/permissions";
import { schoolHelp, toRecord } from "@/server/help/help";
import { replyHelpAction } from "@/server/help/help-actions";

type Params = Promise<{ id: string }>;

export default function HelpRequestPage({ params }: { params: Params }) {
  return (
    <div className="max-w-3xl space-y-4">
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <Request params={params} />
      </Suspense>
    </div>
  );
}

async function Request({ params }: { params: Params }) {
  const user = await requireUser();
  if (!can(user.roles, "help.request")) redirect("/admin");
  const t = await getTranslations("help");
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id < 1) notFound();
  const { sdb } = await getSchoolDb();
  const r = await schoolHelp(sdb, id);
  if (!r) notFound();
  return (
    <>
      <Link href="/admin/help" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:underline">
        <ArrowLeft className="size-4" />
        {t("title")}
      </Link>
      <h1 className="text-xl font-semibold">{r.subject}</h1>
      <HelpThread record={toRecord(r)} pdfHref={`/api/pdf/help/${r.id}`} />
      {r.status === "CLOSED" ? <p className="text-sm text-muted-foreground">{t("closedNote")}</p> : <ReplyForm action={replyHelpAction} id={r.id} />}
    </>
  );
}
