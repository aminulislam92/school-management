// /super/search — the schools' websites and Google (T19.4–T19.6, SUPER_ADMIN): the Google service
// account that submits every school's sitemap to Search Console, and each open school's state —
// submitted when, when Google last read it, whether the home page is on Google — with "submit
// again" and "check now". Filter: all / not on Google yet. Demo and closed schools are not listed.
import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { cn } from "cn";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requirePermission } from "@/server/auth/dal";
import { googleView } from "@/server/seo/google-settings";
import { clearGoogleAction, saveGoogleAction, superSchoolSearchAction, testGoogleAction } from "@/server/seo/search-actions";
import { schoolOrigin, searchConsoleList } from "@/server/seo/search-console";
import { type SearchState, searchState } from "@/server/seo/search-state";
import { GoogleForm } from "./google-form";
import { SchoolButtons } from "./school-buttons";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const tone: Record<SearchState, string> = {
  onGoogle: "border-emerald-300 bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200",
  submitted: "border-sky-300 bg-sky-50 text-sky-800 dark:bg-sky-950 dark:text-sky-200",
  notVerified: "border-amber-300 bg-amber-50 text-amber-900 dark:bg-amber-950 dark:text-amber-100",
  error: "border-red-300 bg-red-50 text-red-800 dark:bg-red-950 dark:text-red-200",
  notSubmitted: "",
};

export default async function SuperSearchPage({ searchParams }: { searchParams: SearchParams }) {
  const t = await getTranslations("superSearch");
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
        <p className="max-w-3xl text-sm text-muted-foreground">{t("hint")}</p>
      </div>
      <Suspense fallback={<Skeleton className="h-96 w-full max-w-6xl" />}>
        <Search searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Search({ searchParams }: { searchParams: SearchParams }) {
  await requirePermission("super.manage");
  await connection();
  const t = await getTranslations("superSearch");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  const missing = (await searchParams).show === "missing";
  const [view, schools] = await Promise.all([googleView(), searchConsoleList()]);
  const rows = schools.map((s) => ({ ...s, state: searchState(s.searchConsole) }));
  const count = (st: SearchState) => rows.filter((r) => r.state === st).length;
  const shown = missing ? rows.filter((r) => r.state !== "onGoogle") : rows;
  const day = (d: Date | null | undefined) => (d ? format.dateTime(d, { dateStyle: "medium", timeZone: "Asia/Dhaka" }) : "—");
  const tiles = [
    { k: "all", v: rows.length },
    { k: "onGoogle", v: count("onGoogle") },
    { k: "submitted", v: count("submitted") },
    { k: "problem", v: count("error") + count("notVerified") },
    { k: "notSubmitted", v: count("notSubmitted") },
  ] as const;

  return (
    <div className="max-w-6xl space-y-6">
      <Card id="google-connection" className={!view.connected ? "border-amber-300 dark:border-amber-800" : undefined}>
        <CardHeader>
          <CardTitle className="text-base">{t("connection.title")}</CardTitle>
          <p className="text-sm text-muted-foreground">
            {t("connection.hint")}{" "}
            <Link href="/super/manual/super/super-search" className="text-primary underline-offset-4 hover:underline">{t("connection.howTo")}</Link>
          </p>
        </CardHeader>
        <CardContent>
          <GoogleForm
            view={{ ...view, testedAt: view.testedAt?.toISOString() ?? null }}
            save={saveGoogleAction}
            test={testGoogleAction}
            clear={clearGoogleAction}
          />
        </CardContent>
      </Card>

      <div className="grid gap-2 sm:grid-cols-5" id="search-totals">
        {tiles.map((x) => (
          <Card key={x.k} data-tile={x.k}>
            <CardContent className="py-3">
              <div className="text-xs text-muted-foreground">{t(`tiles.${x.k}`)}</div>
              <div className="text-lg font-semibold tabular-nums">{format.number(x.v)}</div>
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="flex gap-3 text-sm" id="search-filter">
        <Link href="/super/search" className={cn("underline-offset-4", !missing ? "font-semibold" : "text-muted-foreground hover:underline")}>{t("all", { n: rows.length })}</Link>
        <Link href="/super/search?show=missing" className={cn("underline-offset-4", missing ? "font-semibold" : "text-muted-foreground hover:underline")}>{t("missingOnly", { n: rows.length - count("onGoogle") })}</Link>
      </div>

      {shown.length === 0 ? (
        <p className="text-sm text-muted-foreground" id="search-none">{missing ? t("noneMissing") : t("none")}</p>
      ) : (
        <div className="overflow-x-auto rounded-md border">
          <Table id="search-table">
            <TableHeader>
              <TableRow>
                <TableHead>{t("schools.school")}</TableHead>
                <TableHead>{t("schools.state")}</TableHead>
                <TableHead>{t("schools.submitted")}</TableHead>
                <TableHead>{t("schools.read")}</TableHead>
                <TableHead>{t("schools.home")}</TableHead>
                <TableHead className="text-right"><span className="sr-only">{t("schools.actions")}</span></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {shown.map((s) => {
                const r = s.searchConsole;
                const origin = schoolOrigin(s);
                return (
                  <TableRow key={s.id} data-school={s.code} data-state={s.state}>
                    <TableCell>
                      <Link href={`/super/schools/${s.id}`} className="font-medium hover:underline">{bn ? s.nameBn : s.nameEn}</Link>
                      <a href={origin} target="_blank" rel="noreferrer" className="block text-xs text-muted-foreground hover:underline">{origin.replace(/^https:\/\//, "")}</a>
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline" className={tone[s.state]}>{t(`states.${s.state}`)}</Badge>
                      {r?.lastError && <span className="mt-1 block max-w-56 text-xs text-destructive">{t(`errors.${r.lastError}`)}</span>}
                      {!!r?.sitemapErrors && <span className="mt-1 block text-xs text-destructive">{t("schools.sitemapErrors", { n: r.sitemapErrors })}</span>}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-sm">{day(r?.submittedAt)}</TableCell>
                    <TableCell className="whitespace-nowrap text-sm">{r?.submittedAt ? (r.lastDownloadedAt ? day(r.lastDownloadedAt) : t("schools.notYet")) : "—"}</TableCell>
                    <TableCell className="text-sm">
                      {r?.homeVerdict === "PASS" ? t("schools.homeOn", { date: day(r.homeLastCrawl) }) : r?.homeCoverage ? <span className="text-muted-foreground">{r.homeCoverage}</span> : "—"}
                    </TableCell>
                    <TableCell className="text-right">
                      <SchoolButtons schoolId={s.id} submitted={!!r?.submittedAt} disabled={!view.connected} act={superSchoolSearchAction} />
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}
      <p className="text-xs text-muted-foreground">{t("footnote")}</p>
    </div>
  );
}
