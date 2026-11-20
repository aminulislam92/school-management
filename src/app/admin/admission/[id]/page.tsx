// /admin/admission/[id] — one admission circular (T6.9): the dashboard (T10.1), publish or take
// back, seats and applications per class, edit, and (a draft nobody applied to) delete.
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { ArrowLeft, ArrowRight, ExternalLink, Pause, Play, Trash2 } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { toDhakaYmd } from "@/lib/dates";
import { getSchoolDb } from "@/lib/tenant";
import { requirePermission } from "@/server/auth/dal";
import { can } from "@/server/auth/permissions";
import { deleteCircularAction, publishCircularAction, saveCircularAction, setSeatOpenAction } from "@/server/admission/admission-actions";
import { formNeeds, overallPhase, seatPhase } from "@/server/admission/admission-schema";
import { waitingPayments } from "@/server/admission/applications";
import { circularChoices, getCircular } from "@/server/admission/circulars";
import { admissionDashboard } from "@/server/admission/dashboard";
import { AdmissionDashboardCard } from "../_components/admission-dashboard";
import { SeatDocsForm } from "../_components/docs-forms";
import { saveSeatDocsAction } from "@/server/admission/admission-docs-actions";
import { readSeatDocs } from "@/server/admission/admission-docs-schema";
import { saveQuotasAction } from "@/server/admission/quota-actions";
import { quotaSeats, readQuotas } from "@/server/admission/quota-schema";
import { QuotaRulesForm } from "../_components/quota-forms";
import { CircularForm } from "../_components/circular-form";
import { PhaseBadge } from "../_components/phase-badge";
import { PublishButton } from "../_components/publish-button";

type Params = Promise<{ id: string }>;
type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default async function CircularPage({ params, searchParams }: { params: Params; searchParams: SearchParams }) {
  const t = await getTranslations("onlineAdmission");
  return (
    <div className="max-w-4xl space-y-4">
      <Link href="/admin/admission" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" />{t("back")}</Link>
      <Suspense fallback={<Skeleton className="h-[40rem] w-full" />}>
        <Circular params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Circular({ params, searchParams }: { params: Params; searchParams: SearchParams }) {
  const user = await requirePermission("admission.manage");
  const { sdb } = await getSchoolDb();
  const id = Number((await params).id);
  const c = Number.isInteger(id) && id > 0 ? await getCircular(sdb, id) : null;
  if (!c) notFound();
  const t = await getTranslations("onlineAdmission");
  const tq = await getTranslations("admissionQuota");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  const [{ sessions, classes }, waiting] = await Promise.all([circularChoices(sdb), waitingPayments(sdb, c.id)]);
  await connection();
  const now = new Date();
  const phase = overallPhase(c, c.seats, now);
  const dash = c.applications > 0 ? await admissionDashboard(sdb, c.id, toDhakaYmd(now)) : null;
  const ageText = (min: number | null, max: number | null) => (min !== null && max !== null ? t("ageRange", { min, max }) : min !== null ? t("ageFrom", { min }) : t("ageUpTo", { max: max ?? 0 }));
  const day = (d: Date) => format.dateTime(d, { day: "numeric", month: "short", timeZone: "Asia/Dhaka" });
  const saved = (await searchParams).saved === "new";
  const n = (x: number) => format.number(x);
  const taka = (s: string) => (Number(s) === 0 ? t("free") : format.number(Number(s), { style: "currency", currency: "BDT", maximumFractionDigits: 2 }));
  const seatOf = new Map(c.seats.map((s) => [s.classId, s]));
  const initial: Record<string, string> = {
    title: c.title, sessionId: String(c.sessionId), applyFrom: toDhakaYmd(c.applyFrom), applyTo: toDhakaYmd(c.applyTo), ageOn: c.ageOn ? c.ageOn.toISOString().slice(0, 10) : "", notes: c.notes ?? "",
    ...Object.fromEntries(c.seats.flatMap((s) => [[`seats_${s.classId}`, String(s.seats)], [`fee_${s.classId}`, Number(s.fee) ? String(Number(s.fee)) : ""], [`selection_${s.classId}`, s.selection], [`status_${s.classId}`, s.isOpen ? "OPEN" : "CLOSED"], [`from_${s.classId}`, s.applyFrom ? toDhakaYmd(s.applyFrom) : ""], [`to_${s.classId}`, s.applyTo ? toDhakaYmd(s.applyTo) : ""], [`minAge_${s.classId}`, s.minAge === null ? "" : String(s.minAge)], [`maxAge_${s.classId}`, s.maxAge === null ? "" : String(s.maxAge)]])),
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-semibold">{c.title}</h1>
        <PhaseBadge phase={phase} />
      </div>
      <p className="text-sm text-muted-foreground">
        {t("sessionN", { name: c.session.name })} · {format.dateTime(c.applyFrom, { dateStyle: "long", timeZone: "Asia/Dhaka" })} – {format.dateTime(c.applyTo, { dateStyle: "long", timeZone: "Asia/Dhaka" })}
      </p>
      {saved && <p role="status" className="text-sm text-emerald-700 dark:text-emerald-400" id="circular-created">{t("created")}</p>}
      {dash && <AdmissionDashboardCard d={dash} />}

      <Card>
        <CardHeader><CardTitle className="text-base">{t("publishTitle")}</CardTitle></CardHeader>
        <CardContent className="flex flex-wrap items-start gap-4">
          <PublishButton action={publishCircularAction.bind(null, c.id, !c.publishedAt)} published={!!c.publishedAt} />
          <div className="min-w-0 flex-1 space-y-1 text-sm text-muted-foreground">
            <p>{c.publishedAt ? t(`publishedHints.${phase}`) : t("draftHint")}</p>
            {c.publishedAt && <Link href={`/admission/${c.id}`} target="_blank" className="inline-flex items-center gap-1 text-foreground underline-offset-4 hover:underline"><ExternalLink className="size-3.5" />{t("seeOnSite")}</Link>}
          </div>
        </CardContent>
      </Card>

      <Card id="seat-summary">
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
          <CardTitle className="text-base">{t("summaryTitle", { n: c.applications })}</CardTitle>
          <span className="flex flex-wrap gap-2">
            {waiting > 0 && <Link href={`/admin/admission/${c.id}/applications?fee=waiting`} className={buttonVariants({ size: "sm", variant: "outline", className: "border-amber-500/60 text-amber-800 dark:text-amber-300" })} id="waiting-link">{t("waitingN", { n: waiting })}</Link>}
            {can(user.roles, "sms.send") && c.applications > 0 && <Link href={`/admin/admission/${c.id}/sms`} className={buttonVariants({ size: "sm", variant: "outline" })} id="applicant-sms">{t("smsApplicants")}</Link>}
            <Link href={`/admin/admission/${c.id}/applications`} className={buttonVariants({ size: "sm" })} id="see-applications">{t("seeApplications")}<ArrowRight className="size-4" /></Link>
          </span>
        </CardHeader>
        <CardContent>
          <ul className="divide-y text-sm">
            {c.seats.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-2.5" data-seat={s.id}>
                <span className="min-w-0">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{bn ? s.class.nameBn : s.class.nameEn}</span>
                    <PhaseBadge phase={seatPhase(c, s, now)} />
                  </span>
                  <span className="block text-muted-foreground">
                    {t("seatLine", { seats: s.seats, fee: taka(s.fee), how: t(`selections.${s.selection}`) })}
                    {(s.applyFrom || s.applyTo) && <> · {t("ownWindow", { from: day(s.applyFrom ?? c.applyFrom), to: day(s.applyTo ?? c.applyTo) })}</>}
                    {(s.minAge !== null || s.maxAge !== null) && <> · {ageText(s.minAge, s.maxAge)}</>}
                  </span>
                </span>
                <span className="flex items-center gap-3">
                  <Link href={`/admin/admission/${c.id}/applications?class=${s.id}`} className="tabular-nums underline-offset-4 hover:underline">{t("appliedN", { n: s.applied })}</Link>
                  <Link href={`/admin/admission/${c.id}/selection?class=${s.id}`} className={buttonVariants({ size: "sm", variant: s.resultAt ? "secondary" : "outline" })} data-select={s.id}>
                    {t(s.resultAt ? "resultOut" : s.selectedAt ? "chosenDraft" : "choose")}
                  </Link>
                  <form action={setSeatOpenAction.bind(null, s.id, !s.isOpen)}>
                    <Button type="submit" size="sm" variant="outline" data-toggle={s.id}>
                      {s.isOpen ? <><Pause className="size-3.5" />{t("stopClass")}</> : <><Play className="size-3.5" />{t("openClass")}</>}
                    </Button>
                  </form>
                </span>
              </li>
            ))}
          </ul>
          {c.seats.length > 0 && <p className="mt-2 text-xs text-muted-foreground">{t("totalSeats", { n: n(c.seats.reduce((x, s) => x + s.seats, 0)) })}</p>}
        </CardContent>
      </Card>

      {c.seats.length > 0 && (() => {
        const rules = readQuotas(c.quotas);
        return (
          <Card id="quota-card">
            <CardHeader><CardTitle className="text-base">{tq("title")}</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              <QuotaRulesForm action={saveQuotasAction.bind(null, c.id)} rules={rules} locked={c.seats.some((s) => !!s.resultAt)} />
              {rules.list.length > 0 && (
                <ul className="space-y-0.5 text-xs text-muted-foreground" id="quota-seats">
                  {c.seats.map((s) => (
                    <li key={s.id}>{bn ? s.class.nameBn : s.class.nameEn}: {quotaSeats(s.seats, rules).map((q) => tq("seatsOf", { kind: tq(`kinds.${q.kind}`), n: q.seats })).join(", ")}</li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        );
      })()}

      {c.seats.length > 0 && (
        <Card id="seat-docs">
          <CardHeader><CardTitle className="text-base">{t("docsTitle")}</CardTitle></CardHeader>
          <CardContent>
            <SeatDocsForm action={saveSeatDocsAction.bind(null, c.id)} seats={c.seats.map((s) => ({ id: s.id, name: bn ? s.class.nameBn : s.class.nameEn, docs: readSeatDocs(s.docs) }))} />
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader><CardTitle className="text-base">{t("edit")}</CardTitle></CardHeader>
        <CardContent>
          {/* keyed by the saved values: after a class is stopped or opened above, the form shows it */}
          <CircularForm
            key={JSON.stringify(initial)}
            action={saveCircularAction.bind(null, c.id)}
            sessions={sessions.map((s) => ({ id: s.id, name: s.name }))}
            classes={classes.map((k) => ({ id: k.id, name: bn ? k.nameBn : k.nameEn, applied: seatOf.get(k.id)?.applied ?? 0, ssc: formNeeds(k).ssc }))}
            initial={initial}
          />
        </CardContent>
      </Card>

      {!c.publishedAt && c.applications === 0 && (
        <form action={deleteCircularAction.bind(null, c.id)} className="flex items-center gap-3">
          <Button type="submit" variant="ghost" className="text-destructive" id="circular-delete"><Trash2 className="size-4" />{t("delete")}</Button>
          <span className="text-xs text-muted-foreground">{t("deleteHint")}</span>
        </form>
      )}
    </div>
  );
}
