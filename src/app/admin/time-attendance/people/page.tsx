// /admin/time-attendance/people — who is who on the machines (T23.3): each person's PIN, card and
// what they enrolled (finger, face, palm); "not enrolled yet" to print for the enrolment day; the
// Excel list to fill in cards and upload back; punches whose PIN is nobody's.
import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { Check } from "lucide-react";
import { ExportLinks } from "@/components/export-links";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { getSchoolDb } from "@/lib/tenant";
import { requirePermission } from "@/server/auth/dal";
import { ensureIdentities, listPeople, unmatchedPunches } from "@/server/time-attendance/people";
import { peopleHref, parsePeopleQuery } from "@/server/time-attendance/people-query";
import { setCardAction } from "@/server/time-attendance/people-actions";
import { CardForm, ImportCardsForm } from "./people-forms";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default async function PeoplePage({ searchParams }: { searchParams: SearchParams }) {
  const t = await getTranslations("timeAttendance.people");
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("hint")}</p>
      </div>
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <People searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function People({ searchParams }: { searchParams: SearchParams }) {
  await requirePermission("timeAttendance.setup");
  await connection();
  const t = await getTranslations("timeAttendance.people");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  const f = parsePeopleQuery(await searchParams);
  const { school, sdb } = await getSchoolDb();
  await ensureIdentities(sdb, school.id); // new students and staff have a PIN at once (the scheduler does it too)
  const [rows, classes, sections, unmatched] = await Promise.all([
    listPeople(sdb, f),
    sdb.schoolClass.findMany({ where: { isActive: true }, orderBy: { order: "asc" }, select: { id: true, nameBn: true, nameEn: true } }),
    f.classId ? sdb.section.findMany({ where: { classId: f.classId, isActive: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }) : Promise.resolve([]),
    unmatchedPunches(sdb),
  ]);
  const query = peopleHref(f, "").replace(/^\?/, "");
  const select = "h-9 rounded-md border bg-background px-2 text-sm";
  const tick = (b: boolean) => (b ? <Check className="mx-auto size-4 text-emerald-600" aria-label="✓" /> : <span className="text-muted-foreground">—</span>);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-2 print:hidden">
        {(["students", "staff"] as const).map((w) => (
          <Link key={w} href={peopleHref({ ...f, who: w, classId: null, sectionId: null })} className={buttonVariants({ variant: f.who === w ? "default" : "outline", size: "sm" })}>
            {t(`who.${w}`)}
          </Link>
        ))}
        <span className="ml-auto"><ExportLinks report="ta-people" query={query} pdf={false} /></span>
      </div>

      <form className="flex flex-wrap items-end gap-3 print:hidden" action="/admin/time-attendance/people">
        {f.who === "staff" && <input type="hidden" name="who" value="staff" />}
        {f.who === "students" && (
          <>
            <label className="space-y-1 text-sm">
              <span className="block">{t("class")}</span>
              <select name="class" defaultValue={f.classId ?? ""} className={select}>
                <option value="">{t("allClasses")}</option>
                {classes.map((c) => <option key={c.id} value={c.id}>{bn ? c.nameBn : c.nameEn}</option>)}
              </select>
            </label>
            {f.classId && (
              <label className="space-y-1 text-sm">
                <span className="block">{t("section")}</span>
                <select name="section" defaultValue={f.sectionId ?? ""} className={select}>
                  <option value="">{t("allSections")}</option>
                  {sections.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </label>
            )}
          </>
        )}
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="pending" value="1" defaultChecked={f.pending} className="size-4 accent-primary" />
          {t("pendingOnly")}
        </label>
        <button type="submit" className={buttonVariants({ variant: "outline", size: "sm" })}>{t("show")}</button>
      </form>

      <p className="text-sm text-muted-foreground">{t("count", { n: rows.length })}</p>
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("none")}</p>
      ) : (
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>PIN</TableHead>
                <TableHead>{t("cols.name")}</TableHead>
                <TableHead>{t(f.who === "staff" ? "cols.post" : "cols.class")}</TableHead>
                {f.who === "students" && <TableHead className="text-right">{t("cols.roll")}</TableHead>}
                <TableHead className="text-center">{t("methods.finger")}</TableHead>
                <TableHead className="text-center">{t("methods.face")}</TableHead>
                <TableHead className="text-center">{t("methods.palm")}</TableHead>
                <TableHead>{t("cols.card")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={r.id} data-pin={r.pin}>
                  <TableCell className="font-mono">{r.pin}</TableCell>
                  <TableCell>{(bn ? r.nameBn : null) || r.nameEn}</TableCell>
                  <TableCell className="text-sm">{r.place}</TableCell>
                  {f.who === "students" && <TableCell className="text-right tabular-nums">{r.roll !== null ? format.number(r.roll) : ""}</TableCell>}
                  <TableCell className="text-center">{tick(r.hasFinger)}</TableCell>
                  <TableCell className="text-center">{tick(r.hasFace)}</TableCell>
                  <TableCell className="text-center">{tick(r.hasPalm)}</TableCell>
                  <TableCell className="min-w-44">
                    <span className="hidden font-mono print:inline">{r.cardNo ?? ""}</span>
                    <span className="print:hidden"><CardForm action={setCardAction.bind(null, r.id)} card={r.cardNo} /></span>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      <Card className="print:hidden" id="import-cards">
        <CardHeader>
          <CardTitle className="text-base">{t("importTitle")}</CardTitle>
          <p className="text-sm text-muted-foreground">{t("importHint")}</p>
        </CardHeader>
        <CardContent><ImportCardsForm /></CardContent>
      </Card>

      {unmatched.length > 0 && (
        <Card className="print:hidden" id="unmatched">
          <CardHeader>
            <CardTitle className="text-base">{t("unmatchedTitle")}</CardTitle>
            <p className="text-sm text-muted-foreground">{t("unmatchedHint")}</p>
          </CardHeader>
          <CardContent>
            <ul className="divide-y text-sm">
              {unmatched.map((u) => (
                <li key={u.pin} className="flex justify-between gap-3 py-1.5">
                  <span className="font-mono">PIN {u.pin}</span>
                  <span className="text-muted-foreground">{t("unmatchedLine", { n: u.count, at: u.last ? format.dateTime(u.last, { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Dhaka" }) : "—" })}</span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
