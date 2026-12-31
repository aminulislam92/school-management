// /admin/students/collect/12?status=PENDING&section=&q= (T28): what one class's families sent. The
// office checks each row, fixes the roll or section where two give the same, ticks and approves.
import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { notFound } from "next/navigation";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { ArrowLeft, FilePlus2 } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { getSchoolDb } from "@/lib/tenant";
import { requirePermission } from "@/server/auth/dal";
import { signedFileUrl } from "@/server/storage/signed-url";
import { ENTRY_STATUSES, formById, listEntries } from "@/server/students/entries";
import { entryChoices } from "@/server/students/entry-choices";
import { approveEntriesAction, rejectEntriesAction } from "@/server/students/entry-office-actions";
import { DEVICE_RE } from "@/server/students/entry-guard";
import { ApproveForm } from "../_components/approve-form";

type Props = { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
const selectClass = "h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";

export default async function CollectClassPage(props: Props) {
  const t = await getTranslations("entryOffice");
  return (
    <div className="max-w-6xl space-y-5">
      <Link href="/admin/students/collect" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" />{t("title")}</Link>
      <Suspense fallback={<Skeleton className="h-96 w-full" />}><Entries {...props} /></Suspense>
    </div>
  );
}

async function Entries({ params, searchParams }: Props) {
  await requirePermission("student.write");
  await connection(); // the photos' addresses last a short time
  const { sdb } = await getSchoolDb();
  const id = Number((await params).id);
  const form = Number.isInteger(id) && id > 0 ? await formById(sdb, id) : null;
  if (!form) notFound();
  const t = await getTranslations("entryOffice");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  const sp = await searchParams;
  const status = ENTRY_STATUSES.find((s) => s === one(sp.status)) ?? "PENDING";
  const q = one(sp.q).slice(0, 60);
  const device = DEVICE_RE.test(one(sp.device)) ? one(sp.device) : null; // T28.9: everything one phone sent
  const choices = await entryChoices(sdb, form);
  const sectionId = choices.sections.find((s) => String(s.id) === one(sp.section))?.id ?? null;
  const [rows, counts] = await Promise.all([
    listEntries(sdb, form, { status, sectionId, q, device }),
    sdb.studentEntry.groupBy({ by: ["status"], where: { formId: form.id }, _count: { _all: true } }),
  ]);
  const n = (s: string) => counts.find((c) => c.status === s)?._count._all ?? 0;
  const list = rows.map((r) => ({
    id: r.id, entryNo: r.entryNo, name: bn ? r.nameBn : r.nameEn, other: bn ? r.nameEn : r.nameBn, father: r.fatherName, phone: r.phone, sectionId: r.sectionId, roll: r.roll, flags: r.flags, note: r.note,
    born: format.dateTime(r.dateOfBirth, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }), photo: r.photoKey ? signedFileUrl(r.photoKey) : null,
    student: r.student && { id: r.studentId!, code: r.student.studentCode }, device: r.device,
  }));
  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">{t("listTitle", { class: bn ? form.class.nameBn : form.class.nameEn })}</h1>
          <p className="text-sm text-muted-foreground">{form.session.name}</p>
        </div>
        <Link href={`/admin/students/collect/${form.id}/new`} className={buttonVariants({ variant: "outline" })} id="to-paper"><FilePlus2 className="size-4" />{t("typePaper")}</Link>
      </div>
      <nav className="flex flex-wrap gap-2" aria-label={t("status")}>
        {ENTRY_STATUSES.map((s) => <Link key={s} href={`/admin/students/collect/${form.id}?status=${s}`} aria-current={s === status ? "page" : undefined} className={buttonVariants({ variant: s === status ? "default" : "outline", size: "sm" })} data-tab={s}>{t(`tabs.${s}`)} ({format.number(n(s))})</Link>)}
      </nav>
      <form className="flex flex-wrap items-end gap-2" id="entry-filter">
        <input type="hidden" name="status" value={status} />
        {choices.sections.length > 1 && (
          <select key={sectionId ?? 0} name="section" aria-label={t("section")} defaultValue={sectionId ?? ""} className={selectClass}>
            <option value="">{t("allSections")}</option>
            {choices.sections.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
          </select>
        )}
        <Input key={q} name="q" defaultValue={q} placeholder={t("search")} aria-label={t("search")} className="h-8 w-64" />
        <Button type="submit" variant="outline" size="sm">{t("show")}</Button>
      </form>
      {device && (
        <p className="flex flex-wrap items-center gap-3 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm dark:border-amber-800 dark:bg-amber-950" id="device-filter">
          {t("deviceOnly", { n: list.length })}
          <Link href={`/admin/students/collect/${form.id}?status=${status}`} className="text-primary underline">{t("deviceAll")}</Link>
        </p>
      )}
      <ApproveForm key={`${status}:${sectionId}:${q}:${device}`} reject={rejectEntriesAction.bind(null, form.id)} formId={form.id} status={status} rows={list} sections={choices.sections.map(({ id, label }) => ({ id, label }))} action={approveEntriesAction.bind(null, form.id)} />
    </>
  );
}
