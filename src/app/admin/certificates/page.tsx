// /admin/certificates — the certificate register (T13.8): every certificate given, newest first,
// 50 a page; search by number or name, filter by kind, year and issued/cancelled; print again
// (the second print says "duplicate"), cancel a wrong one with a reason (certificate.cancel;
// a TC is taken back from the student's profile instead), Excel/PDF of the same list.
// certificate.print + the plan's certificates module; always this school's (sdb).
import { Suspense } from "react";
import Link from "next/link";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { FileDown, Search, Settings } from "lucide-react";
import { ExportLinks } from "@/components/export-links";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { getSchoolDb } from "@/lib/tenant";
import { requireFeature, requirePermission } from "@/server/auth/dal";
import { can } from "@/server/auth/permissions";
import { cancelCertificateAction } from "@/server/certificates/certificate-actions";
import { CERTIFICATE_KINDS, parseRegisterParams, type RegisterFilter } from "@/server/certificates/certificate-schema";
import { listCertificates, REGISTER_PAGE } from "@/server/certificates/register";
import { CancelForm } from "./cancel-form";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default async function CertificatesPage({ searchParams }: { searchParams: SearchParams }) {
  const t = await getTranslations("certificateRegister");
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("hint")}</p>
      </div>
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <Register searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

/** The address of this list with some filters changed (page back to 1 unless given). */
function hrefOf(f: RegisterFilter, change: Partial<RegisterFilter> = {}) {
  const n = { ...f, page: 1, ...change };
  const p = new URLSearchParams();
  if (n.kind) p.set("kind", n.kind);
  if (n.year) p.set("year", String(n.year));
  if (n.status) p.set("status", n.status);
  if (n.q) p.set("q", n.q);
  if (n.page > 1) p.set("page", String(n.page));
  const s = p.toString();
  return s ? `/admin/certificates?${s}` : "/admin/certificates";
}

async function Register({ searchParams }: { searchParams: SearchParams }) {
  const user = await requirePermission("certificate.print");
  await requireFeature("certificates");
  const { sdb } = await getSchoolDb();
  const f = parseRegisterParams(await searchParams);
  const { rows, total, years } = await listCertificates(sdb, f);
  const t = await getTranslations("certificateRegister");
  const tk = await getTranslations("certificates.kinds");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  const mayCancel = can(user.roles, "certificate.cancel");
  const maySet = can(user.roles, "settings.manage");
  const pages = Math.max(1, Math.ceil(total / REGISTER_PAGE));
  const query = hrefOf(f).split("?")[1] ?? "";
  const when = (d: Date) => format.dateTime(d, { dateStyle: "medium", timeZone: "Asia/Dhaka" });
  const by = (u: (typeof rows)[number]["issuedBy"]) => (u ? (bn ? u.staff?.nameBn || u.staff?.nameEn : u.staff?.nameEn) || u.email || u.phone : null);
  return (
    <div className="space-y-4">
      <form role="search" action="/admin/certificates" className="flex flex-wrap items-end gap-2" id="register-filter">
        <div className="space-y-1">
          <label htmlFor="r-kind" className="text-xs text-muted-foreground">{t("kind")}</label>
          <select key={`k${f.kind}`} id="r-kind" name="kind" defaultValue={f.kind ?? ""} className="h-8 rounded-md border bg-background px-2 text-sm">
            <option value="">{t("all")}</option>
            {CERTIFICATE_KINDS.map((k) => <option key={k} value={k}>{tk(k)}</option>)}
          </select>
        </div>
        <div className="space-y-1">
          <label htmlFor="r-year" className="text-xs text-muted-foreground">{t("year")}</label>
          <select key={`y${f.year}`} id="r-year" name="year" defaultValue={f.year ? String(f.year) : ""} className="h-8 rounded-md border bg-background px-2 text-sm">
            <option value="">{t("all")}</option>
            {years.map((y) => <option key={y} value={y}>{format.number(y, { useGrouping: false })}</option>)}
          </select>
        </div>
        <div className="space-y-1">
          <label htmlFor="r-status" className="text-xs text-muted-foreground">{t("status")}</label>
          <select key={`s${f.status}`} id="r-status" name="status" defaultValue={f.status ?? ""} className="h-8 rounded-md border bg-background px-2 text-sm">
            <option value="">{t("all")}</option>
            <option value="ISSUED">{t("statuses.ISSUED")}</option>
            <option value="CANCELLED">{t("statuses.CANCELLED")}</option>
          </select>
        </div>
        <Input key={f.q} id="r-q" name="q" type="search" defaultValue={f.q} placeholder={t("searchHint")} aria-label={t("search")} className="h-8 max-w-xs" />
        <Button type="submit" size="sm" variant="outline" className="h-8">
          <Search className="size-4" />
          {t("search")}
        </Button>
        <ExportLinks report="certificates" query={query} idPrefix="certificates" />
        {maySet && (
          <Link href="/admin/settings/certificates" className={buttonVariants({ size: "sm", variant: "ghost" })} id="certificate-settings">
            <Settings className="size-4" />{t("settings")}
          </Link>
        )}
      </form>
      <p className="text-sm text-muted-foreground" id="register-count">{t("count", { n: total })}</p>

      {rows.length === 0 ? (
        <p id="list-empty" className="rounded-md border p-6 text-center text-sm text-muted-foreground">{f.q || f.kind || f.year || f.status ? t("noMatch") : t("empty")}</p>
      ) : (
        <div className="overflow-x-auto rounded-md border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("cols.number")}</TableHead>
                <TableHead>{t("cols.kind")}</TableHead>
                <TableHead>{t("cols.name")}</TableHead>
                <TableHead>{t("cols.issued")}</TableHead>
                <TableHead className="text-right">{t("cols.prints")}</TableHead>
                <TableHead>{t("cols.status")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((c) => {
                const cancelled = c.status === "CANCELLED";
                const person = c.studentId ? `/admin/students/${c.studentId}` : c.staffId ? `/admin/staff/${c.staffId}/certificate` : null;
                return (
                  <TableRow key={c.id} data-certificate={c.number} className={cancelled ? "text-muted-foreground" : undefined}>
                    <TableCell className="font-mono text-sm">
                      <a href={`/api/pdf/certificate/${c.id}`} target="_blank" rel="noopener" className={`inline-flex items-center gap-1 hover:underline ${cancelled ? "line-through" : ""}`} title={t("print")}>
                        <FileDown className="size-3.5" />{c.number}
                      </a>
                    </TableCell>
                    <TableCell className="text-sm">{tk(c.kind)}</TableCell>
                    <TableCell className="text-sm">{person ? <Link href={person} className="hover:underline">{c.name}</Link> : c.name}</TableCell>
                    <TableCell className="text-sm">
                      {when(c.issuedAt)}
                      {by(c.issuedBy) && <div className="text-xs text-muted-foreground">{by(c.issuedBy)}</div>}
                    </TableCell>
                    <TableCell className="text-right text-sm tabular-nums">{format.number(c.printCount)}</TableCell>
                    <TableCell className="text-sm">
                      {cancelled ? (
                        <div>
                          <Badge variant="destructive">{t("statuses.CANCELLED")}</Badge>
                          <div className="mt-1 max-w-xs text-xs">{c.cancelledAt && when(c.cancelledAt)}{c.cancelReason && `: ${c.cancelReason}`}</div>
                        </div>
                      ) : (
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge variant="outline">{t("statuses.ISSUED")}</Badge>
                          {mayCancel && (c.kind === "TC" ? (
                            <span className="text-xs text-muted-foreground">{t("tcHint")}</span>
                          ) : (
                            <CancelForm number={c.number} action={cancelCertificateAction.bind(null, c.id)} />
                          ))}
                        </div>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}
      {pages > 1 && (
        <nav aria-label={t("pages")} className="flex items-center gap-2 text-sm">
          {f.page > 1 && <Link href={hrefOf(f, { page: f.page - 1 })} className={buttonVariants({ size: "sm", variant: "outline" })} id="page-prev">{t("prev")}</Link>}
          <span className="text-muted-foreground">{t("page", { page: f.page, pages })}</span>
          {f.page < pages && <Link href={hrefOf(f, { page: f.page + 1 })} className={buttonVariants({ size: "sm", variant: "outline" })} id="page-next">{t("next")}</Link>}
        </nav>
      )}
    </div>
  );
}
