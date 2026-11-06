// /admin/exams/12/admit-cards — admit cards and the seat plan for one exam (US-7.6, T4.12).
// ADMIN and office staff. Admit cards: per class or section, as PDF (2 per A4 page).
// Seat plan: type the rooms ("name, seats" per line), pick classes, mix or not → see who sits
// where, then the PDF (a summary page + one page per room for its door). The form is a plain
// GET form: everything is in the address, so the PDF link carries the same plan.
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getFormatter, getTranslations } from "next-intl/server";
import { AlertTriangle, ArrowLeft, FileText, LayoutGrid } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { getSchoolDb } from "@/lib/tenant";
import { requireFeature, requirePermission } from "@/server/auth/dal";
import { can } from "@/server/auth/permissions";
import { admitOverview, seatPlanData } from "@/server/exams/admit-cards";
import { parseSeatQuery, seatQueryString } from "@/server/exams/seat-query";
import { rollRanges } from "@/server/services/seat-plan";

type Params = Promise<{ id: string }>;
type SearchParams = Promise<Record<string, string | string[] | undefined>>;
const pdfLink = "inline-flex h-7 items-center gap-1 rounded-md border px-2 text-xs hover:bg-muted";

export default function AdmitCardsPage({ params, searchParams }: { params: Params; searchParams: SearchParams }) {
  return (
    <Suspense fallback={<Skeleton className="h-[32rem] w-full max-w-5xl" />}>
      <AdmitCards params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function AdmitCards({ params, searchParams }: { params: Params; searchParams: SearchParams }) {
  const user = await requirePermission("certificate.print");
  await requireFeature("exams");
  const t = await getTranslations("admitCard");
  const ts = await getTranslations("seatPlan");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  const name = (x: { nameBn: string | null; nameEn: string }) => (bn && x.nameBn ? x.nameBn : x.nameEn);
  const n = (x: number) => format.number(x);
  const { sdb } = await getSchoolDb();
  const id = Number((await params).id);
  const o = Number.isInteger(id) ? await admitOverview(sdb, id) : null;
  if (!o) notFound();
  const q = parseSeatQuery(await searchParams);
  const classIds = q.asked ? q.classIds : o.classes.map((c) => c.id);
  const plan = q.rooms?.ok && classIds.length ? await seatPlanData(sdb, id, classIds, q.rooms.rooms, q.mix) : null;
  const className = (cid: number) => name(o.classes.find((c) => c.id === cid) ?? { nameBn: "", nameEn: "" });

  return (
    <div className="max-w-5xl space-y-6">
      {can(user.roles, "exam.manage") && (
        <Link href={`/admin/exams/${o.exam.id}`} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="size-4" />
          {t("back")}
        </Link>
      )}
      <div>
        <h1 className="text-2xl font-semibold">{t("pageTitle", { exam: o.exam.name })}</h1>
        <p className="text-sm text-muted-foreground">{o.exam.session} · {t("hint")}</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t("cardsTitle")}</CardTitle>
        </CardHeader>
        <CardContent>
          {o.classes.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t("noClasses")}</p>
          ) : (
            <ul className="divide-y" id="admit-classes">
              {o.classes.map((c) => (
                <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5" data-class={c.id}>
                  <div>
                    <div className="font-medium">{name(c)} <span className="text-sm font-normal text-muted-foreground">· {t("students", { n: c.students })}</span></div>
                    {c.dated < c.subjects && (
                      <p className="flex items-center gap-1 text-xs text-amber-700 dark:text-amber-400" data-undated>
                        <AlertTriangle className="size-3.5" />
                        {t("undated", { n: c.subjects - c.dated, total: c.subjects })}
                      </p>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {c.students > 0 && (
                      <a href={`/api/pdf/admit-cards/${o.exam.id}?class=${c.id}`} target="_blank" rel="noopener" className={pdfLink} data-pdf="class">
                        <FileText className="size-3.5" />
                        {t("wholeClass")}
                      </a>
                    )}
                    {c.sections.filter((s) => s.students > 0).map((s) => (
                      <a key={s.id} href={`/api/pdf/admit-cards/${o.exam.id}?section=${s.id}`} target="_blank" rel="noopener" className={pdfLink} data-pdf="section">
                        {t("sectionN", { section: s.name, n: s.students })}
                      </a>
                    ))}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{ts("title")}</CardTitle>
          <p className="text-sm text-muted-foreground">{ts("hint")}</p>
        </CardHeader>
        <CardContent className="space-y-4">
          <form action={`/admin/exams/${o.exam.id}/admit-cards`} className="grid gap-4 md:grid-cols-[1fr_16rem]" id="seat-form">
            <div className="space-y-1.5">
              <label htmlFor="rooms" className="text-sm font-medium">{ts("rooms")}</label>
              <Textarea id="rooms" name="rooms" rows={6} defaultValue={q.roomsText} placeholder={ts("roomsPlaceholder")} className="font-mono text-sm" aria-invalid={q.rooms?.ok === false} />
              {q.rooms && !q.rooms.ok && <p role="alert" className="text-sm text-destructive" id="rooms-error">{ts(`errors.${q.rooms.error}`, { line: q.rooms.line ?? 0 })}</p>}
            </div>
            <div className="space-y-3">
              <fieldset className="space-y-1.5">
                <legend className="text-sm font-medium">{ts("classes")}</legend>
                {o.classes.map((c) => (
                  <label key={c.id} className="flex items-center gap-2 text-sm">
                    <input type="checkbox" name="classes" value={c.id} defaultChecked={classIds.includes(c.id)} className="size-4 accent-primary" />
                    {name(c)} <span className="text-muted-foreground">({n(c.students)})</span>
                  </label>
                ))}
              </fieldset>
              <label className="flex items-start gap-2 text-sm">
                <input type="checkbox" name="mix" value="1" defaultChecked={q.mix} className="mt-0.5 size-4 accent-primary" id="mix" />
                <span>{ts("mix")}</span>
              </label>
              <Button type="submit" id="seat-submit">
                <LayoutGrid className="size-4" />
                {ts("make")}
              </Button>
            </div>
          </form>
          {q.asked && classIds.length === 0 && <p role="alert" className="text-sm text-destructive">{ts("errors.noClass")}</p>}

          {plan && (
            <div className="space-y-3" id="seat-result">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm">{ts("line", { students: plan.students, seats: plan.capacity, rooms: plan.rooms.length })}</p>
                {plan.students > 0 && (
                  <a href={`/api/pdf/seat-plan/${o.exam.id}?${seatQueryString({ classIds, roomsText: q.roomsText, mix: q.mix })}`} target="_blank" rel="noopener" className="inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-sm hover:bg-muted" id="seat-pdf">
                    <FileText className="size-4" />
                    {ts("pdf")}
                  </a>
                )}
              </div>
              {plan.short > 0 && <p role="alert" className="text-sm font-medium text-destructive" id="seat-short">{ts("short", { n: plan.short })}</p>}
              <div className="overflow-x-auto rounded-md border">
                <Table id="seat-table">
                  <TableHeader>
                    <TableRow>
                      <TableHead>{ts("room")}</TableHead>
                      <TableHead className="text-right">{ts("seats")}</TableHead>
                      <TableHead>{ts("who")}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {plan.rooms.map((r) => {
                      const seats = plan.seats.filter((s) => s.room === r.name);
                      const groups = new Map<string, { classId: number; section: string; rolls: number[] }>();
                      for (const s of seats) {
                        const k = `${s.student.classKey}/${s.student.section}`;
                        const g = groups.get(k) ?? { classId: s.student.classKey, section: s.student.section, rolls: [] };
                        g.rolls.push(s.student.roll);
                        groups.set(k, g);
                      }
                      return (
                        <TableRow key={r.name} data-room={r.name}>
                          <TableCell className="font-medium">{r.name}</TableCell>
                          <TableCell className="text-right tabular-nums">{n(seats.length)} / {n(r.seats)}</TableCell>
                          <TableCell className="whitespace-normal text-sm">
                            {[...groups.values()].map((g) => (
                              <div key={`${g.classId}/${g.section}`}>
                                {className(g.classId)} ({g.section}): {ts("rollList")} {rollRanges(g.rolls).map(([a, b]) => (a === b ? n(a) : `${n(a)}–${n(b)}`)).join(", ")}
                              </div>
                            ))}
                            {seats.length === 0 && <span className="text-muted-foreground">{ts("empty")}</span>}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
