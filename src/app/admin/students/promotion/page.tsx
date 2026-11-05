// /admin/students/promotion?session=3&class=9&rolls=section|class — year-end promotion wizard
// (ADMIN, US-3.6). 1) pick the session and class, 2) check and change the preview,
// 3) run it. See src/server/students/promotion.ts for the rules.
import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { getLocale, getTranslations } from "next-intl/server";
import { AlertTriangle, ArrowRight, CheckCircle2, Filter } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { getSchoolDb } from "@/lib/tenant";
import { sessionTypeOf } from "@/server/academic/teachers";
import { requirePermission } from "@/server/auth/dal";
import { ROLL_MODES, type RollMode } from "@/server/services/promotion";
import { promotionSetup } from "@/server/students/promotion";
import { runPromotionAction } from "@/server/students/promotion-actions";
import { PromotionForm } from "./promotion-form";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
const selectClass = "h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";

export default async function PromotionPage({ searchParams }: { searchParams: SearchParams }) {
  const t = await getTranslations("promotion");
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("hint")}</p>
      </div>
      <Suspense fallback={<Skeleton className="h-96 w-full max-w-5xl" />}>
        <Promotion searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Promotion({ searchParams }: { searchParams: SearchParams }) {
  await requirePermission("student.promote");
  const t = await getTranslations("promotion");
  const bn = (await getLocale()) === "bn";
  const name = (x: { nameBn: string; nameEn: string }) => (bn ? x.nameBn : x.nameEn);
  const { sdb } = await getSchoolDb();
  await connection();
  const [sessions, classes] = await Promise.all([
    sdb.academicSession.findMany({ orderBy: [{ startDate: "desc" }], select: { id: true, name: true, type: true, isCurrent: true } }),
    sdb.schoolClass.findMany({ where: { isActive: true }, orderBy: { order: "asc" }, select: { id: true, nameBn: true, nameEn: true, level: true } }),
  ]);
  if (sessions.length === 0) return <p className="rounded-md border p-6 text-center text-sm text-muted-foreground">{t("noSessions")}</p>;
  const sp = await searchParams;
  const session = sessions.find((s) => s.id === Number(one(sp.session))) ?? sessions.find((s) => s.isCurrent) ?? sessions[0];
  const own = classes.filter((c) => sessionTypeOf(c.level) === session.type);
  const cls = own.find((c) => c.id === Number(one(sp.class))) ?? own[0];
  const mode: RollMode = (ROLL_MODES as readonly string[]).includes(one(sp.rolls)) ? (one(sp.rolls) as RollMode) : "section";
  const setup = cls ? await promotionSetup(sdb, session.id, cls.id, mode, new Date()) : null;
  const doneParts = /^(\d+)-(\d+)-(\d+)$/.exec(one(sp.done));
  const done = doneParts ? { promoted: Number(doneParts[1]), detained: Number(doneParts[2]), graduated: Number(doneParts[3]) } : null;

  return (
    <div className="max-w-6xl space-y-5">
      <form action="/admin/students/promotion" className="flex flex-wrap items-end gap-3" id="promotion-target">
        <div className="space-y-1">
          <label htmlFor="pr-session" className="block text-xs text-muted-foreground">{t("fromSession")}</label>
          <select key={session.id} id="pr-session" name="session" defaultValue={session.id} className={selectClass}>
            {sessions.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
        </div>
        <div className="space-y-1">
          <label htmlFor="pr-class" className="block text-xs text-muted-foreground">{t("class")}</label>
          <select key={cls?.id ?? 0} id="pr-class" name="class" defaultValue={cls?.id} className={selectClass}>
            {own.map((c) => (
              <option key={c.id} value={c.id}>{name(c)}</option>
            ))}
          </select>
        </div>
        <fieldset className="space-y-1">
          <legend className="text-xs text-muted-foreground">{t("rolls")}</legend>
          <div className="flex h-8 items-center gap-4 text-sm">
            {ROLL_MODES.map((m) => (
              <label key={`${m}:${mode}`} className="flex items-center gap-1.5">
                <input type="radio" name="rolls" value={m} defaultChecked={m === mode} className="size-4 accent-primary" />
                {t(`rollModes.${m}`)}
              </label>
            ))}
          </div>
        </fieldset>
        <Button type="submit" variant="outline">
          <Filter className="size-4" />
          {t("show")}
        </Button>
      </form>

      {done && (
        <p role="status" id="promotion-done" className="flex items-center gap-2 rounded-md border border-emerald-500/50 p-4 text-sm text-emerald-700 dark:text-emerald-400">
          <CheckCircle2 className="size-4" />
          {t("done", done)}
        </p>
      )}

      {!setup ? (
        <p className="rounded-md border p-6 text-center text-sm text-muted-foreground">{t("noClass")}</p>
      ) : (
        <>
          <Card>
            <CardHeader>
              <CardTitle className="flex flex-wrap items-center gap-2 text-base" id="promotion-path">
                {name(setup.cls)} · {setup.from.name}
                <ArrowRight className="size-4" />
                {setup.step === "last" ? t("graduates") : setup.next ? `${name(setup.next)} · ${setup.promoteTo?.name ?? t("noSession")}` : null}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-1.5 text-sm">
              {setup.step === "stageEnd" && <p>{t("stageEnd", { next: setup.next ? name(setup.next) : "" })}</p>}
              <p>{t("detainIn", { session: setup.detainTo?.name ?? t("noSession") })}</p>
              <p id="promotion-result" className={setup.result === "published" ? "" : "text-amber-700 dark:text-amber-400"}>{t(`resultState.${setup.result}`)}</p>
              {(!setup.detainTo || (setup.step !== "last" && !setup.promoteTo)) && (
                <p role="alert" className="flex items-center gap-1.5 text-destructive" id="promotion-no-session">
                  <AlertTriangle className="size-4" />
                  {t("needSession")} <Link href="/admin/academic/sessions" className="underline">{t("toSessions")}</Link>
                </p>
              )}
              {setup.step !== "last" && setup.next && setup.nextSections.length === 0 && <p role="alert" className="text-destructive">{t("noSections", { class: name(setup.next) })}</p>}
              {setup.done > 0 && <p className="text-muted-foreground" id="promotion-already">{t("already", { n: setup.done })}</p>}
            </CardContent>
          </Card>

          {setup.rows.length === 0 ? (
            <p className="rounded-md border p-6 text-center text-sm text-muted-foreground" id="promotion-empty">{setup.done ? t("allDone") : t("noStudents")}</p>
          ) : (
            <PromotionForm
              key={`${setup.from.id}:${setup.cls.id}:${mode}`}
              action={runPromotionAction.bind(null, setup.from.id, setup.cls.id)}
              rows={setup.rows}
              actions={setup.actions}
              nextSections={setup.nextSections}
              ownSections={setup.ownSections}
              groups={setup.groups}
              nextHasGroups={setup.next?.hasGroups ?? false}
              ownHasGroups={setup.cls.hasGroups}
              bn={bn}
            />
          )}
        </>
      )}
    </div>
  );
}
