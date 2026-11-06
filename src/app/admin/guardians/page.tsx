// /admin/guardians?q=01711&page=2 — every guardian once, with all their children.
// The search box is a plain GET form: no JavaScript needed, the filter lives in the address.
import { Suspense } from "react";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { ChevronLeft, ChevronRight, Search, X } from "lucide-react";
import { ExportLinks } from "@/components/export-links";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { getSchoolDb } from "@/lib/tenant";
import { requirePermission } from "@/server/auth/dal";
import { GUARDIAN_PAGE_SIZE, parseGuardianListParams } from "@/server/guardians/guardian-schema";
import { listGuardians } from "@/server/guardians/guardians";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default function GuardiansPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <div className="space-y-6">
      <Suspense fallback={<Skeleton className="h-96 w-full max-w-5xl" />}>
        <Guardians searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Guardians({ searchParams }: { searchParams: SearchParams }) {
  await requirePermission("student.write");
  const t = await getTranslations("guardiansPage");
  const ta = await getTranslations("admissionForm");
  const bn = (await getLocale()) === "bn";
  const query = parseGuardianListParams(await searchParams);
  const { sdb } = await getSchoolDb();
  const list = await listGuardians(sdb, query);
  const href = (page: number) => {
    const sp = new URLSearchParams();
    if (query.q) sp.set("q", query.q);
    if (page > 1) sp.set("page", String(page));
    const s = sp.toString();
    return s ? `/admin/guardians?${s}` : "/admin/guardians";
  };
  const from = (list.page - 1) * GUARDIAN_PAGE_SIZE + 1;

  return (
    <div className="max-w-5xl space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h1 className="text-2xl font-semibold">{t("title")}</h1>
          <p className="text-sm text-muted-foreground">{t("hint")}</p>
        </div>
        <ExportLinks report="guardians" query={query.q ? new URLSearchParams({ q: query.q }).toString() : ""} idPrefix="guardians" />
      </div>
      <form role="search" action="/admin/guardians" className="flex max-w-xl gap-2">
        <Input key={query.q} id="g-q" name="q" type="search" defaultValue={query.q} placeholder={t("searchHint")} maxLength={60} aria-label={t("search")} />
        <Button type="submit" size="sm" className="h-8">
          <Search className="size-4" />
          {t("search")}
        </Button>
        {query.q && (
          <Link href="/admin/guardians" className={buttonVariants({ variant: "ghost", size: "sm", className: "h-8" })}>
            <X className="size-4" />
            {t("clear")}
          </Link>
        )}
      </form>

      {list.total === 0 ? (
        <p id="list-empty" className="rounded-md border p-6 text-center text-sm text-muted-foreground">{query.q ? t("noMatch") : t("empty")}</p>
      ) : (
        <>
          <p id="list-summary" className="text-sm text-muted-foreground">{t("summary", { total: list.total, from, to: from + list.rows.length - 1 })}</p>
          <div className="overflow-x-auto rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("name")}</TableHead>
                  <TableHead>{ta("phone")}</TableHead>
                  <TableHead>{t("children")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {list.rows.map((g) => (
                  <TableRow key={g.id} data-guardian={g.phone}>
                    <TableCell>
                      <Link href={`/admin/guardians/${g.id}`} className="font-medium hover:underline">{g.name}</Link>
                      {g.occupation && <div className="text-xs text-muted-foreground">{g.occupation}</div>}
                    </TableCell>
                    <TableCell>
                      <a href={`tel:${g.phone}`} className="tabular-nums hover:underline">{g.phone}</a>
                    </TableCell>
                    <TableCell>
                      <ul className="flex flex-wrap gap-1.5">
                        {g.students.map((s) => (
                          <li key={s.student.id}>
                            <Link href={`/admin/students/${s.student.id}?tab=guardians`} className="inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs hover:bg-muted">
                              {bn ? s.student.nameBn : s.student.nameEn}
                              <span className="text-muted-foreground">· {ta(`relations.${s.relation}`)}</span>
                              {s.isPrimary && <Badge className="h-4 px-1 text-[10px]">{t("primary")}</Badge>}
                              {s.student.status !== "ACTIVE" && <span className="text-muted-foreground">({t(`statuses.${s.student.status}`)})</span>}
                            </Link>
                          </li>
                        ))}
                        {g.students.length === 0 && <li className="text-xs text-muted-foreground">{t("noChildren")}</li>}
                      </ul>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          {list.pages > 1 && (
            <nav aria-label={t("pages")} className="flex items-center justify-between gap-2">
              {list.page > 1 ? (
                <Link href={href(list.page - 1)} rel="prev" className={buttonVariants({ variant: "outline", size: "sm" })}>
                  <ChevronLeft className="size-4" />
                  {t("prev")}
                </Link>
              ) : (
                <span />
              )}
              <span id="page-of" className="text-sm text-muted-foreground">{t("pageOf", { page: list.page, pages: list.pages })}</span>
              {list.page < list.pages ? (
                <Link href={href(list.page + 1)} rel="next" className={buttonVariants({ variant: "outline", size: "sm" })}>
                  {t("next")}
                  <ChevronRight className="size-4" />
                </Link>
              ) : (
                <span />
              )}
            </nav>
          )}
        </>
      )}
    </div>
  );
}
