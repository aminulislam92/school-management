// /admin/students/collect/12/340 (T28): one entry in full — correct it, send it back or turn it away.
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { ArrowLeft } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { getSchoolDb } from "@/lib/tenant";
import { EntryForm } from "@/app/f/_components/entry-form";
import { requirePermission } from "@/server/auth/dal";
import { fileDataUri } from "@/server/storage/data-uri";
import { entryById } from "@/server/students/entries";
import { entryChoices } from "@/server/students/entry-choices";
import { decideEntryAction, officeCorrectAction } from "@/server/students/entry-office-actions";
import { readValues } from "@/server/students/entry-schema";
import { siteAddress } from "@/server/students/school-address";
import { CopyLink } from "../../_components/copy-link";
import { DecideForm } from "../../_components/decide-form";
import { PaperLook } from "../../_components/paper-look";

type Params = Promise<{ id: string; entryId: string }>;

export default function EntryPage({ params }: { params: Params }) {
  return <div className="max-w-4xl space-y-5"><Suspense fallback={<Skeleton className="h-96 w-full" />}><Entry params={params} /></Suspense></div>;
}

async function Entry({ params }: { params: Params }) {
  await requirePermission("student.write");
  const { sdb } = await getSchoolDb();
  const [formId, id] = Object.values(await params).map(Number);
  const e = [formId, id].every((n) => Number.isInteger(n) && n > 0) ? await entryById(sdb, formId, id) : null;
  if (!e) notFound();
  const t = await getTranslations("entryOffice");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  const back = `/admin/students/collect/${formId}`;
  const open = e.status === "PENDING" || e.status === "RETURNED";
  return (
    <>
      <Link href={back} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" />{t("listTitle", { class: bn ? e.form.class.nameBn : e.form.class.nameEn })}</Link>
      <div>
        <h1 className="flex flex-wrap items-center gap-2 text-2xl font-semibold">{bn ? e.nameBn : e.nameEn}<Badge variant="outline">{t(`tabs.${e.status}`)}</Badge></h1>
        <p className="text-sm text-muted-foreground">{t("sentLine", { no: e.entryNo, when: format.dateTime(e.createdAt, { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Dhaka" }) })}</p>
        {e.note && <p className="mt-1">{t("noteIs", { note: e.note })}</p>}
        {e.student && <p className="mt-1"><Link href={`/admin/students/${e.studentId}`} className="text-primary underline">{t("toStudent", { code: e.student.studentCode })}</Link></p>}
      </div>
      {e.status !== "APPROVED" && <DecideForm status={e.status} action={decideEntryAction.bind(null, formId, e.id)} />}
      {open && (
        <>
          <div className="space-y-1"><p className="text-sm text-muted-foreground">{t("ownLink")}</p><CopyLink url={`${await siteAddress()}/f/e/${e.token}`} /></div>
          <PaperLook><EntryForm action={officeCorrectAction.bind(null, e.id)} choices={await entryChoices(sdb, e.form)} values={readValues(e.values)} photo={(await fileDataUri(e.photoKey)) ?? undefined} submit={t("saveFix")} to={back} /></PaperLook>
        </>
      )}
    </>
  );
}
