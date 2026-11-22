// /admin/admission/[id]/applications/[appId] — one application for the office (T6.10): what the
// parent sent, the fee (TrxIDs to check against the wallet, cash at the office, the gateway),
// and the decision: accept (a free seat), reject with a reason the parent sees, open again.
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { ArrowLeft, ExternalLink, Printer } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { getSchoolDb } from "@/lib/tenant";
import { requirePermission } from "@/server/auth/dal";
import { applicationDetail } from "@/server/admission/applications";
import { acceptAction, cashAction, rejectApplicationAction, rejectPaymentAction, reopenAction, verifyPaymentAction } from "@/server/admission/pay-actions";
import { feeState } from "@/server/admission/payments";
import { applicationDocs } from "@/server/admission/admission-docs";
import { saveDocChecksAction } from "@/server/admission/admission-docs-actions";
import { DocChecksForm } from "../../../_components/docs-forms";
import { QuotaClaimForm } from "../../../_components/quota-forms";
import { setQuotaAction } from "@/server/admission/quota-actions";
import { quotasOn, readQuotas } from "@/server/admission/quota-schema";
import { signedFileUrl } from "@/server/storage/signed-url";
import { personName } from "@/server/fees/reports";
import { DecideButton, ReasonForm } from "../../../_components/decision-forms";
import { SubjectChangeForm } from "../../../_components/subject-change-form";
import { readSubjectIds, subjectChoiceFor, subjectLines, subjectNames } from "@/server/admission/application-subjects";
import { changeApplicationSubjectsAction } from "@/server/admission/application-subjects-actions";

type Params = Promise<{ id: string; appId: string }>;

const PAY_TONE: Record<string, string> = {
  PENDING: "border-amber-500/50 text-amber-700 dark:text-amber-400",
  VERIFIED: "border-emerald-600/50 text-emerald-700 dark:text-emerald-400",
  REJECTED: "border-destructive/50 text-destructive",
  FAILED: "text-muted-foreground",
};

export default async function ApplicationPage({ params }: { params: Params }) {
  return (
    <div className="max-w-5xl space-y-4">
      <Suspense fallback={<Skeleton className="h-[40rem] w-full" />}>
        <Application params={params} />
      </Suspense>
    </div>
  );
}

async function Application({ params }: { params: Params }) {
  await requirePermission("admission.manage");
  const { sdb } = await getSchoolDb();
  const p = await params;
  const circularId = Number(p.id);
  const id = Number(p.appId);
  const a = Number.isInteger(circularId) && Number.isInteger(id) && id > 0 ? await applicationDetail(sdb, circularId, id) : null;
  if (!a) notFound();
  await connection(); // the photo's address is signed for a short time
  const photo = signedFileUrl(a.photoKey);
  const [docs, choice, names] = await Promise.all([
    applicationDocs(sdb, a.id), // T10.4
    subjectChoiceFor(sdb, { classId: a.seat.classId, groupId: a.groupId }), // T10.10: what the class/group offers
    subjectNames(sdb, [...readSubjectIds(a.electiveSubjectIds), ...(a.optionalSubjectId ? [a.optionalSubjectId] : [])]),
  ]);
  const t = await getTranslations("onlineAdmission");
  const ta = await getTranslations("apply");
  const tf = await getTranslations("admissionForm");
  const tq = await getTranslations("admissionQuota");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  const st = feeState(a);
  const taka = (x: string | number) => format.number(Number(x), { style: "currency", currency: "BDT", maximumFractionDigits: 2 });
  const when = (d: Date) => format.dateTime(d, { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Dhaka" });
  const who = (u: Parameters<typeof personName>[0] | null) => (u ? (bn ? personName(u).nameBn : personName(u).nameEn) : null);
  const lines = subjectLines(a, names, bn);
  const rows: [string, string | null][] = [
    [ta("fields.nameBn"), a.nameBn],
    [ta("fields.nameEn"), a.nameEn],
    [ta("fields.dateOfBirth"), format.dateTime(a.dateOfBirth, { dateStyle: "long", timeZone: "UTC" })],
    [ta("fields.birthRegNo"), a.birthRegNo],
    [ta("fields.gender"), tf(`genders.${a.gender}`)],
    [ta("fields.religion"), tf(`religions.${a.religion}`)],
    [ta("fields.prevSchoolRequired"), [a.prevSchool, a.prevClass].filter(Boolean).join(", ") || null],
    ...(a.group ? [[ta("fields.groupId"), bn ? a.group.nameBn : a.group.nameEn] as [string, string]] : []),
    ...(lines ? ([[ta("fields.electiveSubjectIds"), lines.main], [ta("fields.optionalSubjectId"), lines.fourth]] as [string, string | null][]) : []),
    ...(a.sscRoll ? ([[ta("sscTitle"), `${ta(`boards.${a.sscBoard}`)}, ${a.sscYear}`], [ta("sscRollReg"), `${a.sscRoll} / ${a.sscRegNo}`], [ta("fields.sscGpa"), a.sscGpa?.toFixed(2) ?? null]] as [string, string | null][]) : []),
    // the parents: "করিম উদ্দিন (MD. KARIM UDDIN)", then what else the family gave
    ...(["father", "mother"] as const).flatMap((who) => {
      const x = who === "father"
        ? { name: a.fatherName, en: a.fatherNameEn, dead: a.fatherDead, phone: a.fatherPhone, nid: a.fatherNid, work: a.fatherOccupation }
        : { name: a.motherName, en: a.motherNameEn, dead: a.motherDead, phone: a.motherPhone, nid: a.motherNid, work: a.motherOccupation };
      const more: [string, string | null][] = [[ta(`parent.review.${who}Phone`), x.phone], [ta(`parent.review.${who}Nid`), x.nid], [ta(`parent.review.${who}Occupation`), x.work]];
      return [[ta(`parent.review.${who}Name`), [x.name, x.en && `(${x.en})`, x.dead && `· ${ta("parent.dead")}`].filter(Boolean).join(" ")] as [string, string | null], ...more.filter(([, v]) => v)];
    }),
    [ta("fields.guardianRelation"), a.guardianRelation === "OTHER" && a.guardianName ? `${a.guardianName} (${a.guardianLabel ?? tf("relations.OTHER")})` : tf(`relations.${a.guardianRelation}`)],
    ...(a.guardianRelation === "OTHER"
      ? ([[ta("parent.review.guardianNid"), a.guardianNid], [ta("parent.review.guardianOccupation"), a.guardianOccupation]] as [string, string | null][]).filter(([, v]) => v)
      : []),
    [ta("fields.phone"), a.phone],
    [ta("place.present"), a.address],
    ...(a.permanentAddress || a.photoKey ? [[ta("place.permanent"), a.permanentAddress ?? ta("place.same")] as [string, string | null]] : []),
  ];

  return (
    <>
      <Link href={`/admin/admission/${circularId}/applications`} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" />{t("applicationsTitle")}</Link>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-semibold">{bn ? a.nameBn : a.nameEn}</h1>
        <Badge variant="outline" data-status={a.status} id="app-status">{t(`statuses.${a.status}`)}</Badge>
      </div>
      <p className="text-sm text-muted-foreground">
        <span className="font-mono">{a.appNo}</span> · {bn ? a.seat.class.nameBn : a.seat.class.nameEn} · {t("appliedAt", { when: when(a.createdAt) })}
        {" · "}
        <Link href={`/admission/a/${a.token}`} target="_blank" className="inline-flex items-center gap-1 underline-offset-4 hover:underline"><ExternalLink className="size-3.5" />{t("parentCopy")}</Link>
        {" · "}
        <a href={`/api/pdf/application/${a.id}`} target="_blank" rel="noopener" className="inline-flex items-center gap-1 underline-offset-4 hover:underline" id="application-pdf"><Printer className="size-3.5" />{t("applicationPdf")}</a>
      </p>

      <div className="grid gap-4 lg:grid-cols-[1fr_24rem]">
        <Card>
          <CardHeader><CardTitle className="text-base">{t("details")}</CardTitle></CardHeader>
          <CardContent>
            {photo && (
              // eslint-disable-next-line @next/next/no-img-element -- a short-lived signed address of a private file
              <img src={photo} alt={ta("photoAlt")} className="mb-3 h-32 w-24 rounded-md border object-cover" id="app-photo" />
            )}
            <dl className="grid gap-x-6 sm:grid-cols-2">
              {rows.map(([k, v]) => (
                <div key={k} className="grid grid-cols-[8rem_1fr] gap-2 border-b py-1.5 text-sm">
                  <dt className="text-muted-foreground">{k}</dt>
                  <dd className="break-words font-medium">{v ?? "—"}</dd>
                </div>
              ))}
            </dl>
          </CardContent>
        </Card>

        <div className="space-y-4">
          <Card id="decision">
            <CardHeader><CardTitle className="text-base">{t("decisionTitle")}</CardTitle></CardHeader>
            <CardContent className="space-y-3 text-sm">
              {a.status === "PAID" && <p className="text-emerald-700 dark:text-emerald-400">{t("acceptedBy", { who: who(a.decidedBy) ?? t("gateway"), when: a.decidedAt ? when(a.decidedAt) : "" })}</p>}
              {a.status === "REJECTED" && (
                <>
                  <p className="text-destructive">{t("rejectedBy", { who: who(a.decidedBy) ?? "", when: a.decidedAt ? when(a.decidedAt) : "" })}</p>
                  {a.decisionNote && <p className="rounded-md bg-muted p-2">{a.decisionNote}</p>}
                  <DecideButton action={reopenAction.bind(null, a.id)} label={t("decide.reopen")} variant="outline" id="app-reopen" />
                </>
              )}
              {a.status === "SUBMITTED" && (st.free || st.verified) && (
                <div className="space-y-1">
                  <DecideButton action={acceptAction.bind(null, a.id)} label={t("decide.accept")} id="app-accept" />
                  <p className="text-xs text-muted-foreground">{t("decide.acceptHint")}</p>
                </div>
              )}
              {a.status === "SUBMITTED" && !st.free && !st.verified && <p className="text-muted-foreground">{t("decide.waitFee")}</p>}
              {(a.status === "SUBMITTED" || a.status === "PAID") && (
                <div className="space-y-1 border-t pt-3">
                  <p className="font-medium">{t("decide.rejectTitle")}</p>
                  <ReasonForm action={rejectApplicationAction.bind(null, a.id)} label={t("decide.reject")} placeholder={t("decide.reasonPlaceholder")} sms id="app-reject" />
                </div>
              )}
              {!["SUBMITTED", "PAID", "REJECTED"].includes(a.status) && <p className="text-muted-foreground">{t("decide.later")}</p>}
            </CardContent>
          </Card>

          {choice && (
            <Card id="subjects">
              <CardHeader><CardTitle className="text-base">{t("subjects.title")}</CardTitle></CardHeader>
              <CardContent className="space-y-2 text-sm">
                {a.status === "ADMITTED" ? (
                  <p className="text-muted-foreground">{t("subjects.admitted")}</p>
                ) : (
                  <>
                    <p className="text-xs text-muted-foreground">{t("subjects.hint")}</p>
                    <SubjectChangeForm
                      offered={choice.offered} rule={choice.rule}
                      ids={readSubjectIds(a.electiveSubjectIds).join(",")} fourth={a.optionalSubjectId ? String(a.optionalSubjectId) : ""}
                      action={changeApplicationSubjectsAction.bind(null, circularId, a.id)}
                    />
                  </>
                )}
              </CardContent>
            </Card>
          )}

          {quotasOn(readQuotas(a.circular.quotas)) && (
            <Card id="quota">
              <CardHeader><CardTitle className="text-base">{t("quotaTitle")}</CardTitle></CardHeader>
              <CardContent className="space-y-2">
                {a.selectedVia && <p className="text-sm font-medium" id="selected-via">{t("selectedVia", { how: a.selectedVia === "TWIN" ? tq("twinSeat") : tq(`kinds.${a.selectedVia}`) })}</p>}
                <QuotaClaimForm
                  action={setQuotaAction.bind(null, a.id)}
                  kinds={readQuotas(a.circular.quotas).list.map((r) => r.kind)}
                  twins={readQuotas(a.circular.quotas).twins}
                  quota={a.quota} twin={a.twinAppNo} refused={a.quotaRefused} locked={!!a.seat.resultAt}
                />
              </CardContent>
            </Card>
          )}

          {docs && docs.rows.length > 0 && (
            <Card id="docs">
              <CardHeader><CardTitle className="text-base">{t("docsTitle")}</CardTitle></CardHeader>
              <CardContent className="space-y-2 text-sm">
                {docs.notSeen.length > 0 && <p className="text-xs text-amber-700 dark:text-amber-400" id="docs-not-seen">{t("docsNotSeen", { n: docs.notSeen.length })}</p>}
                <DocChecksForm
                  action={saveDocChecksAction.bind(null, a.id)}
                  rows={docs.rows.map((r) => ({
                    kind: r.kind, need: r.need, fileUrl: signedFileUrl(r.fileKey), uploaded: r.uploadedAt ? when(r.uploadedAt) : null, seen: !!r.seenAt,
                    seenLine: r.seenAt ? t("docSeenBy", { who: who(r.seenBy) ?? "—", when: when(r.seenAt) }) : null,
                  }))}
                />
              </CardContent>
            </Card>
          )}

          <Card id="fee">
            <CardHeader><CardTitle className="text-base">{t("feeTitle", { fee: st.free ? t("free") : taka(st.fee) })}</CardTitle></CardHeader>
            <CardContent className="space-y-3 text-sm">
              {st.free && <p className="text-muted-foreground">{t("feeFree")}</p>}
              {a.payments.length === 0 && !st.free && <p className="text-muted-foreground">{t("noPayments")}</p>}
              <ul className="space-y-3">
                {a.payments.map((pay) => (
                  <li key={pay.id} className="space-y-2 rounded-md border p-3" data-payment={pay.id} data-pay-status={pay.status}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-medium">
                        {pay.purpose === "ADMISSION" && <Badge variant="secondary" className="mr-1" data-admission-fee>{t("admissionFee")}</Badge>}
                        {ta(`pay.methods.${pay.method}`)} · {taka(pay.amount.toString())}
                      </span>
                      <Badge variant="outline" className={PAY_TONE[pay.status]}>{t(`payStatus.${pay.status}`)}</Badge>
                    </div>
                    {pay.trxId && <div><span className="text-muted-foreground">{pay.method === "SSLCOMMERZ" ? t("bankTrx") : "TrxID"}: </span><span className="font-mono font-semibold">{pay.trxId}</span></div>}
                    {pay.senderPhone && <div><span className="text-muted-foreground">{t("sender")}: </span><span className="font-mono">{pay.senderPhone}</span></div>}
                    <div className="text-xs text-muted-foreground">
                      {when(pay.createdAt)}
                      {pay.verifiedAt && pay.status !== "PENDING" && <> · {t("checkedBy", { who: who(pay.verifiedBy) ?? t("gateway"), when: when(pay.verifiedAt) })}</>}
                    </div>
                    {pay.purpose === "ADMISSION" && pay.status === "VERIFIED" && (
                      <p className="text-xs" data-admission-receipt>{pay.receiptId ? t("admissionFeeReceipt") : pay.note?.startsWith("noReceipt:") ? t("admissionFeeNoReceipt") : t("admissionFeeLater")}</p>
                    )}
                    {pay.note && pay.status !== "VERIFIED" && <p className="text-xs">{pay.note === "cash" ? t("setAsideCash") : pay.note}</p>}
                    {pay.status === "VERIFIED" && pay.method === "CASH" && pay.note && <p className="text-xs">{pay.note}</p>}
                    {pay.status === "PENDING" && pay.method !== "SSLCOMMERZ" && (
                      <div className="space-y-2 border-t pt-2">
                        <p className="text-xs text-muted-foreground">{t("checkHint", { method: ta(`pay.methods.${pay.method}`) })}</p>
                        <DecideButton action={verifyPaymentAction.bind(null, pay.id)} label={t("decide.verify")} id={`verify-${pay.id}`} />
                        <ReasonForm action={rejectPaymentAction.bind(null, pay.id)} label={t("decide.notFound")} placeholder={t("decide.trxReason")} variant="outline" id={`refuse-${pay.id}`} />
                      </div>
                    )}
                  </li>
                ))}
              </ul>
              {a.status === "SUBMITTED" && !st.free && !st.verified && (
                <div className="space-y-1 border-t pt-3">
                  <p className="font-medium">{t("cashTitle")}</p>
                  <ReasonForm action={cashAction.bind(null, a.id)} label={t("decide.cash", { fee: taka(st.fee) })} placeholder={t("decide.cashNote")} required={false} variant="secondary" id="app-cash" />
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </>
  );
}
