// /admin/admission/[id]/applications — who applied (T6.9): by class and status, a search
// (name, father, application no., phone, birth registration), and Excel / PDF of the list.
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { ArrowLeft, ChevronLeft, ChevronRight, Search } from "lucide-react";
import { ExportLinks } from "@/components/export-links";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { getSchoolDb } from "@/lib/tenant";
import { requirePermission } from "@/server/auth/dal";
import { listApplications, parseApplicationParams, STATUSES, type ApplicationFilter } from "@/server/admission/applications";
import { feeWord } from "@/server/admission/payments";

type Params = Promise<{ id: string }>;
type SearchParams = Promise<Record<string, string | string[] | undefined>>;
const select = "h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";

const applicationQuery = (f: ApplicationFilter, page = 1) =>
  new URLSearchParams({ ...(f.seatId ? { class: String(f.seatId) } : {}), ...(f.status ? { status: f.status } : {}), ...(f.waiting ? { fee: "waiting" } : {}), ...(f.q ? { q: f.q } : {}), ...(page > 1 ? { page: String(page) } : {}) }).toString();

export default async function ApplicationsPage({ params, searchParams }: { params: Params; searchParams: SearchParams }) {
  return (
    <div className="max-w-6xl space-y-4">
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <Applications params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Applications({ params, searchParams }: { params: Params; searchParams: SearchParams }) {
  await requirePermission("admission.manage");
  const { sdb } = await getSchoolDb();
  const id = Number((await params).id);
  const c = Number.isInteger(id) && id > 0
    ? await sdb.admissionCircular.findUnique({ where: { id }, select: { id: true, title: true, seats: { select: { id: true, class: { select: { nameBn: true, nameEn: true, order: true } } } } } })
    : null;
  if (!c) notFound();
  const t = await getTranslations("onlineAdmission");
  const tf = await getTranslations("admissionForm");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  const f = parseApplicationParams(await searchParams);
  const r = await listApplications(sdb, c.id, f);
  const seats = [...c.seats].sort((a, b) => a.class.order - b.class.order);
  const base = `/admin/admission/${c.id}/applications`;
  const href = (page: number) => `${base}?${applicationQuery(f, page)}`;

  return (
    <>
      <Link href={`/admin/admission/${c.id}`} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" />{c.title}</Link>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">{t("applicationsTitle")}</h1>
          <p className="text-sm text-muted-foreground">{t("applicationsCount", { n: r.total })}</p>
        </div>
        {r.total > 0 && <ExportLinks report="admission-applications" query={`circular=${c.id}${applicationQuery(f) ? `&${applicationQuery(f)}` : ""}`} idPrefix="applications" />}
      </div>

      <form className="flex flex-wrap items-end gap-2" id="application-filter">
        <select name="class" defaultValue={f.seatId ?? ""} className={select} aria-label={t("class")}>
          <option value="">{t("allClasses")}</option>
          {seats.map((s) => <option key={s.id} value={s.id}>{bn ? s.class.nameBn : s.class.nameEn}</option>)}
        </select>
        <select name="status" defaultValue={f.status ?? ""} className={select} aria-label={t("status")}>
          <option value="">{t("allStatuses")}</option>
          {STATUSES.map((s) => <option key={s} value={s}>{t(`statuses.${s}`)}</option>)}
        </select>
        <label className="flex h-8 items-center gap-2 rounded-lg border px-2.5 text-sm">
          <input type="checkbox" name="fee" value="waiting" defaultChecked={f.waiting} className="size-4 accent-primary" />{t("waitingOnly")}
        </label>
        <Input name="q" defaultValue={f.q} placeholder={t("searchPlaceholder")} className="w-64" aria-label={t("search")} />
        <Button type="submit" variant="secondary"><Search className="size-4" />{t("search")}</Button>
      </form>

      {r.rows.length === 0 ? (
        <p className="rounded-md border p-6 text-center text-sm text-muted-foreground" id="applications-empty">{f.q || f.seatId || f.status ? t("noneFound") : t("noApplications")}</p>
      ) : (
        <div className="overflow-x-auto rounded-md border">
          <Table id="applications-table">
            <TableHeader>
              <TableRow>
                <TableHead>{t("appNo")}</TableHead>
                <TableHead>{t("child")}</TableHead>
                <TableHead>{t("class")}</TableHead>
                <TableHead>{t("parents")}</TableHead>
                <TableHead>{t("phone")}</TableHead>
                <TableHead>{t("status")}</TableHead>
                <TableHead>{t("appliedOn")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {r.rows.map((a) => (
                <TableRow key={a.id} data-app={a.appNo}>
                  <TableCell className="font-mono text-sm">{a.appNo}</TableCell>
                  <TableCell className="whitespace-normal">
                    <Link href={`${base}/${a.id}`} className="font-medium underline-offset-4 hover:underline">{bn ? a.nameBn : a.nameEn}</Link>
                    <div className="text-xs text-muted-foreground">
                      {bn ? a.nameEn : a.nameBn} · {tf(`genders.${a.gender}`)} · {format.dateTime(a.dateOfBirth, { dateStyle: "medium", timeZone: "UTC" })}
                    </div>
                    <div className="font-mono text-xs text-muted-foreground">{a.birthRegNo}</div>
                  </TableCell>
                  <TableCell className="whitespace-normal text-sm">
                    {bn ? a.seat.class.nameBn : a.seat.class.nameEn}
                    {a.group && <div className="text-xs text-muted-foreground">{bn ? a.group.nameBn : a.group.nameEn}</div>}
                    {a.sscGpa && <div className="text-xs text-muted-foreground">{t("sscGpaN", { gpa: a.sscGpa.toFixed(2) })}</div>}
                  </TableCell>
                  <TableCell className="whitespace-normal text-sm">
                    <div>{a.fatherName}</div>
                    <div className="text-muted-foreground">{a.motherName}</div>
                  </TableCell>
                  <TableCell className="font-mono text-sm">{a.phone}</TableCell>
                  <TableCell>
                    <Badge variant="outline">{t(`statuses.${a.status}`)}</Badge>
                    <div className="mt-1 text-xs text-muted-foreground" data-fee={feeWord(a)}>{t(`feeStates.${feeWord(a)}`)}</div>
                  </TableCell>
                  <TableCell className="text-sm text-muted-foreground">{format.dateTime(a.createdAt, { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Dhaka" })}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      {r.pages > 1 && (
        <div className="flex items-center gap-2 text-sm">
          {f.page > 1 && <Link href={href(f.page - 1)} className={buttonVariants({ variant: "outline", size: "sm" })}><ChevronLeft className="size-4" />{t("prev")}</Link>}
          <span className="tabular-nums">{t("page", { page: f.page, pages: r.pages })}</span>
          {f.page < r.pages && <Link href={href(f.page + 1)} className={buttonVariants({ variant: "outline", size: "sm" })}>{t("next")}<ChevronRight className="size-4" /></Link>}
        </div>
      )}
    </>
  );
}
