// /admin/students/collect/12/new (T28): the office types a paper form; the next one follows straight on.
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { ArrowLeft } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { getSchoolDb } from "@/lib/tenant";
import { EntryForm } from "@/app/f/_components/entry-form";
import { requirePermission } from "@/server/auth/dal";
import { formById } from "@/server/students/entries";
import { entryChoices } from "@/server/students/entry-choices";
import { officeEntryAction } from "@/server/students/entry-office-actions";
import { PaperLook } from "../../_components/paper-look";

export default function TypePaperPage({ params }: { params: Promise<{ id: string }> }) {
  return <div className="max-w-4xl space-y-5"><Suspense fallback={<Skeleton className="h-96 w-full" />}><TypePaper params={params} /></Suspense></div>;
}

async function TypePaper({ params }: { params: Promise<{ id: string }> }) {
  await requirePermission("student.write");
  const { sdb } = await getSchoolDb();
  const id = Number((await params).id);
  const form = Number.isInteger(id) && id > 0 ? await formById(sdb, id) : null;
  if (!form) notFound();
  const t = await getTranslations("entryOffice");
  const cls = (await getLocale()) === "bn" ? form.class.nameBn : form.class.nameEn;
  return (
    <>
      <Link href={`/admin/students/collect/${form.id}`} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" />{t("listTitle", { class: cls })}</Link>
      <div><h1 className="text-2xl font-semibold">{t("typePaperTitle", { class: cls })}</h1><p className="text-sm text-muted-foreground">{t("typePaperHint")}</p></div>
      <PaperLook><EntryForm action={officeEntryAction.bind(null, form.id)} choices={await entryChoices(sdb, form)} submit={t("saveNext")} to="stay" /></PaperLook>
    </>
  );
}
