// /admission/a/<token> — the parent's own copy of an online application (T6.9): the number to
// quote at the school, what was sent, and where it stands. The token in the link is the only
// key (no login), so search engines are told not to keep it. Prints on one page.
import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { CheckCircle2, Download } from "lucide-react";
import { PrintButton } from "@/components/print-button";
import { getCurrentSchool } from "@/lib/tenant";
import { dhakaWhen } from "@/lib/dates";
import { forSchool } from "@/server/db/school-db";
import { fileDataUri } from "@/server/storage/data-uri";
import { applicationByToken } from "@/server/admission/applications";
import { GATEWAY_MIN } from "@/server/admission/pay-schema";
import { examReady, seatPlaces } from "@/server/admission/admission-exam";
import { readRooms } from "@/server/services/admission-exam-plan";
import { applicationPayments, feeState, gatewaysReady, paySettings } from "@/server/admission/payments";
import { admissionFeeState } from "@/server/admission/admission-fee";
import { readSubjectIds, subjectLines, subjectNames } from "@/server/admission/application-subjects";
import { applicationDocs } from "@/server/admission/admission-docs";
import { quotasOn, readQuotas } from "@/server/admission/quota-schema";
import { toDhakaYmd } from "@/lib/dates";
import { SiteFrame } from "../../../_site/site-frame";
import { FeePay } from "../../_components/fee-pay";

export const metadata: Metadata = { robots: { index: false, follow: false } };

type Props = { params: Promise<{ token: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

export default function ApplicationCopyPage(props: Props) {
  return (
    <Suspense fallback={null}>
      <Copy {...props} />
    </Suspense>
  );
}

async function Copy({ params, searchParams }: Props) {
  const school = await getCurrentSchool();
  if (!school) notFound();
  const sdb = forSchool(school.id);
  const token = (await params).token;
  const [a, pays, settings] = await Promise.all([applicationByToken(sdb, token), applicationPayments(sdb, token), paySettings(sdb)]);
  if (!a || !pays) notFound();
  // inside the page: the parent isn't logged in, so a private file's link wouldn't open for them
  const photo = await fileDataUri(a.photoKey);
  const sp = await searchParams;
  const fresh = sp.new === "1";
  const landed = typeof sp.pay === "string" ? sp.pay : null; // back from the gateway
  const st = feeState(pays);
  const gateways = Number(st.fee) >= GATEWAY_MIN ? gatewaysReady(settings) : [];
  // T10.3: a chosen child's admission fee (only after the result, for a class that takes it online)
  if (a.status === "SELECTED" || a.status === "ADMITTED") await connection(); // today, for the last day
  const admitFee = a.status === "SELECTED" || a.status === "ADMITTED" ? await admissionFeeState(sdb, a.id, toDhakaYmd(new Date())) : null;
  const admitGateways = admitFee?.canPay ? gatewaysReady(settings) : [];
  const landedNs = admitFee?.on && a.status === "SELECTED" ? "admitPay" : "pay";
  const docs = await applicationDocs(sdb, a.id); // T10.4
  // T10.10: the subjects chosen (or as the office changed them)
  const subjectsNow = subjectLines(a, await subjectNames(sdb, [...readSubjectIds(a.electiveSubjectIds), ...(a.optionalSubjectId ? [a.optionalSubjectId] : [])]), (await getLocale()) === "bn");
  // T10.7: the room and seat of the test, when the office has set the rooms
  const examSeat = examReady(a.seat, a) && !a.seat.resultAt ? (await seatPlaces(sdb, a.seat.id, readRooms(a.seat.examRooms))).get(a.examRoll!) : undefined;
  const docLanded = typeof sp.doc === "string" ? sp.doc : null;
  // T10.5: a quota and a twin, claimed until the class is chosen (a claim the office refused stays)
  const quotas = readQuotas(a.circular.quotas);
  const canClaim = quotasOn(quotas) && (a.status === "SUBMITTED" || a.status === "PAID") && !a.seat.selectedAt && !a.quotaRefused;
  const quotaLanded = typeof sp.quota === "string" ? sp.quota : null;
  const t = await getTranslations("apply");
  const tf = await getTranslations("admissionForm");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  const fee = Number(a.seat.fee);
  const taka = (x: string | number) => format.number(Number(x), { style: "currency", currency: "BDT", maximumFractionDigits: 2 });
  const when = (d: Date) => format.dateTime(d, { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Dhaka" });
  const rows: [string, string | null][] = [
    [t("fields.nameBn"), a.nameBn],
    [t("fields.nameEn"), a.nameEn],
    [t("fields.dateOfBirth"), format.dateTime(a.dateOfBirth, { dateStyle: "long", timeZone: "UTC" })],
    [t("fields.birthRegNo"), a.birthRegNo],
    [t("fields.gender"), tf(`genders.${a.gender}`)],
    [t("fields.religion"), tf(`religions.${a.religion}`)],
    [t("fields.prevSchoolRequired"), [a.prevSchool, a.prevClass].filter(Boolean).join(", ") || null],
    ...(a.group ? [[t("fields.groupId"), bn ? a.group.nameBn : a.group.nameEn] as [string, string]] : []),
    ...(subjectsNow ? ([[t("fields.electiveSubjectIds"), subjectsNow.main], [t("fields.optionalSubjectId"), subjectsNow.fourth]] as [string, string | null][]) : []),
    ...(a.sscRoll
      ? ([
          [t("sscTitle"), `${t(`boards.${a.sscBoard}`)}, ${a.sscYear}`],
          [t("sscRollReg"), `${a.sscRoll} / ${a.sscRegNo}`],
          [t("fields.sscGpa"), a.sscGpa],
        ] as [string, string | null][])
      : []),
    // the parents: "করিম উদ্দিন (MD. KARIM UDDIN)", then what else the family gave
    ...(["father", "mother"] as const).flatMap((who) => {
      const x = who === "father"
        ? { name: a.fatherName, en: a.fatherNameEn, dead: a.fatherDead, phone: a.fatherPhone, nid: a.fatherNid, work: a.fatherOccupation }
        : { name: a.motherName, en: a.motherNameEn, dead: a.motherDead, phone: a.motherPhone, nid: a.motherNid, work: a.motherOccupation };
      const more: [string, string | null][] = [[t(`parent.review.${who}Phone`), x.phone], [t(`parent.review.${who}Nid`), x.nid], [t(`parent.review.${who}Occupation`), x.work]];
      return [[t(`parent.review.${who}Name`), [x.name, x.en && `(${x.en})`, x.dead && `· ${t("parent.dead")}`].filter(Boolean).join(" ")] as [string, string | null], ...more.filter(([, v]) => v)];
    }),
    [t("fields.guardianRelation"), a.guardianRelation === "OTHER" && a.guardianName ? `${a.guardianName} (${a.guardianLabel ?? tf("relations.OTHER")})` : tf(`relations.${a.guardianRelation}`)],
    ...(a.guardianRelation === "OTHER"
      ? ([[t("parent.review.guardianNid"), a.guardianNid], [t("parent.review.guardianOccupation"), a.guardianOccupation]] as [string, string | null][]).filter(([, v]) => v)
      : []),
    [t("fields.phone"), a.phone],
    [t("place.present"), a.address],
    ...(a.permanentAddress || a.photoKey ? [[t("place.permanent"), a.permanentAddress ?? t("place.same")] as [string, string | null]] : []),
  ];

  return (
    <SiteFrame schoolId={school.id} id="application-copy">
      {fresh && (
        <div role="status" className="mb-6 flex items-start gap-3 border-l-4 border-[var(--site-main)] bg-[var(--site-tint)] p-4 print:hidden" id="apply-done">
          <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-[var(--site-main)]" />
          <div>
            <p className="font-semibold">{t("doneTitle")}</p>
            <p className="text-sm text-[#2E3A46]">{t("doneHint")}</p>
            <a href={`/admission/a/${a.token}/form`} className="mt-3 inline-flex h-11 items-center gap-2 bg-[var(--site-main)] px-4 font-semibold text-white hover:bg-[var(--site-deep)]" id="done-download">
              <Download className="size-5" />{t("downloadForm")}
            </a>
          </div>
        </div>
      )}

      {landed && (
        <p role="status" className={`mb-6 border-l-4 p-4 print:hidden ${landed === "done" ? "border-[var(--site-main)] bg-[var(--site-tint)]" : "border-[#B54708] bg-[#FFFAEB]"}`} id="pay-landed" data-landed={landed}>
          {t.has(`${landedNs}.landed.${landed}`) ? t(`${landedNs}.landed.${landed}`) : t.has(`pay.landed.${landed}`) ? t(`pay.landed.${landed}`) : t("pay.landed.unconfirmed")}
        </p>
      )}

      <article className="border border-[#AEB7C0] p-5 sm:p-8 print:border-0 print:p-0">
        <header className="border-b-2 border-[var(--site-main)] pb-4 text-center">
          <p className="text-xl font-bold">{bn ? school.nameBn : school.nameEn}</p>
          <p className="text-sm text-[#56616D]">{a.circular.title}</p>
          <p className="mt-2 font-semibold">{t("copyTitle")}</p>
        </header>

        <div className="mt-5 flex flex-wrap items-end justify-between gap-4">
          {photo && (
            // eslint-disable-next-line @next/next/no-img-element -- the photo itself, inside the page
            <img src={photo} alt={t("photoAlt")} className="h-32 w-24 border border-[#AEB7C0] object-cover" id="copy-photo" />
          )}
          <div className="mr-auto">
            <p className="text-sm text-[#56616D]">{t("appNo")}</p>
            <p className="font-mono text-3xl font-bold tracking-wide text-[var(--site-main)]" id="copy-appno">{a.appNo}</p>
          </div>
          <dl className="text-right text-sm">
            <div><dt className="inline text-[#56616D]">{t("class")}: </dt><dd className="inline font-semibold">{bn ? a.seat.class.nameBn : a.seat.class.nameEn}</dd></div>
            <div><dt className="inline text-[#56616D]">{t("session")}: </dt><dd className="inline">{a.circular.session.name}</dd></div>
            <div><dt className="inline text-[#56616D]">{t("appliedOn")}: </dt><dd className="inline">{format.dateTime(a.createdAt, { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Dhaka" })}</dd></div>
          </dl>
        </div>

        <dl className="mt-6 grid border-t border-[#E2E6EA] sm:grid-cols-2 sm:gap-x-8">
          {rows.map(([k, val]) => (
            <div key={k} className="grid grid-cols-[9rem_1fr] gap-2 border-b border-[#E2E6EA] py-2 text-sm">
              <dt className="text-[#56616D]">{k}</dt>
              <dd className="break-words font-medium">{val ?? "—"}</dd>
            </div>
          ))}
        </dl>

        {/* the admission test: once the office has set it and given a roll, until the result */}
        {!a.seat.resultAt && examReady(a.seat, a) && (
          <div className="mt-6 border-2 border-[var(--site-main)] p-4" id="copy-exam">
            <p className="font-bold">{t("exam.title")}</p>
            <dl className="mt-2 grid gap-x-6 gap-y-1 text-sm sm:grid-cols-3">
              <div><dt className="text-[#56616D]">{t("exam.roll")}</dt><dd className="text-2xl font-bold" id="copy-exam-roll">{format.number(a.examRoll!)}</dd></div>
              <div><dt className="text-[#56616D]">{t("exam.when")}</dt><dd className="font-semibold">{dhakaWhen(a.seat.examAt!, bn)}</dd></div>
              <div><dt className="text-[#56616D]">{t("exam.where")}</dt><dd className="font-semibold">{a.seat.examPlace}</dd></div>
              {examSeat && <div><dt className="text-[#56616D]">{t("exam.room")}</dt><dd className="font-semibold" id="copy-exam-room">{t("exam.roomSeat", { room: examSeat.room, seat: examSeat.seat })}</dd></div>}
            </dl>
            <a href={`/admission/a/${a.token}/admit-card`} target="_blank" rel="noopener" className="mt-3 inline-flex h-10 items-center gap-1.5 bg-[var(--site-main)] px-4 text-sm font-semibold text-white hover:bg-[var(--site-deep)] print:hidden" id="copy-admit-card">
              {t("exam.download")}
            </a>
            <p className="mt-2 text-sm text-[#2E3A46]">{t("exam.bring")}</p>
          </div>
        )}

        <div className="mt-6 grid gap-4 sm:grid-cols-2">
          <div className="border border-[#E2E6EA] p-4">
            <p className="text-sm text-[#56616D]">{t("status")}</p>
            <p className="mt-1 text-lg font-bold" id="copy-status" data-status={a.status}>{t(`statuses.${a.status}`)}</p>
            <p className="mt-1 text-sm text-[#2E3A46]">{t(`statusHints.${a.status}`)}</p>
            {(a.status === "REJECTED" || a.status === "NOT_SELECTED") && a.decisionNote && <p className="mt-2 text-sm font-medium text-[#7A271A]" id="copy-reason">{t("reason", { reason: a.decisionNote })}</p>}
            {a.status === "WAITING" && a.waitingPlace !== null && <p className="mt-2 text-sm font-semibold" id="copy-waiting">{t("waitingPlace", { n: a.waitingPlace })}</p>}
            {a.status === "SELECTED" && admitFee?.confirmedAt && <p className="mt-2 text-sm font-semibold text-[var(--site-main)]" id="copy-confirmed">{t("admitPay.confirmed")}</p>}
            {a.status === "SELECTED" && !admitFee?.confirmedAt && a.admitBy && <p className="mt-2 text-sm font-semibold text-[#7A271A]" id="copy-admit-by">{t("admitBy", { day: format.dateTime(new Date(`${a.admitBy}T00:00:00Z`), { dateStyle: "long", timeZone: "UTC" }) })}</p>}
            {a.status === "SELECTED" && a.seat.resultNote && <p className="mt-2 whitespace-pre-line border-l-4 border-[var(--site-main)] bg-[var(--site-tint)] p-2 text-sm" id="copy-result-note">{a.seat.resultNote}</p>}
            {a.seat.resultAt && <Link href={`/admission/${a.circular.id}/result/${a.seat.id}`} className="mt-2 inline-block text-sm text-[var(--site-main)] underline underline-offset-4 print:hidden" id="copy-result-link">{t("seeResult")}</Link>}
          </div>
          <div className="border border-[#E2E6EA] p-4">
            <p className="text-sm text-[#56616D]">{t("fee")}</p>
            <p className="mt-1 text-lg font-bold">{fee === 0 ? t("free") : taka(fee)}</p>
            <p className="mt-1 text-sm text-[#2E3A46]" id="copy-fee" data-fee={st.free ? "free" : st.verified ? "paid" : st.pending ? "waiting" : "due"}>
              {st.free
                ? t("feeNone")
                : st.verified
                  ? t("pay.paidBy", { method: t(`pay.methods.${st.verified.method}`), when: when(st.verified.verifiedAt ?? st.verified.createdAt) })
                  : st.pending
                    ? t("pay.waiting", { method: t(`pay.methods.${st.pending.method}`), trxId: st.pending.trxId ?? "" })
                    : a.status === "SUBMITTED" ? t("pay.due") : t("feeLater")}
            </p>
          </div>
        </div>

        <p className="mt-6 text-xs text-[#56616D]">{t("keepCopy")}</p>
      </article>

      {/* Paying the fee (T6.10): only while it is owed */}
      {st.canPay && (
        <section aria-labelledby="pay-title" className="mt-8 print:hidden" id="pay-section">
          <h2 id="pay-title" className="text-2xl font-bold">{t("pay.title", { amount: taka(st.fee) })}</h2>
          <div className="mt-4">
            <FeePay token={token} appNo={a.appNo} amount={taka(st.fee)} gateways={gateways} cash={settings?.cashEnabled ?? true} instructions={settings?.instructions ?? null} />
          </div>
        </section>
      )}

      {/* Quota and twin (T10.5) */}
      {quotasOn(quotas) && (canClaim || a.quota || a.twinAppNo) && (
        <section aria-labelledby="quota-title" className="mt-8 print:hidden" id="quota">
          <h2 id="quota-title" className="text-2xl font-bold">{t("quota.title")}</h2>
          <p className="mt-1 text-sm text-[#2E3A46]">{t("quota.hint")}</p>
          {quotaLanded && (
            <p role="status" className={`mt-3 border-l-4 p-3 text-sm ${quotaLanded === "ok" ? "border-[var(--site-main)] bg-[var(--site-tint)]" : "border-[#B54708] bg-[#FFFAEB]"}`} id="quota-landed" data-landed={quotaLanded}>
              {t.has(`quota.landed.${quotaLanded}`) ? t(`quota.landed.${quotaLanded}`) : t("quota.landed.quota")}
            </p>
          )}
          {(a.quota || a.twinAppNo) && (
            <p className="mt-3 text-sm" id="quota-now">
              {a.quota && <>{t("quota.claimed", { kind: t(`quota.kinds.${a.quota}`) })}{a.quotaRefused ? ` — ${t("quota.refused")}` : ""} </>}
              {a.twinAppNo && t("quota.twinNamed", { appNo: a.twinAppNo })}
            </p>
          )}
          {canClaim && (
            <form action={`/api/admission/quota/${encodeURIComponent(token)}`} method="post" className="mt-4 flex flex-wrap items-end gap-3">
              {quotas.list.length > 0 && (
                <label className="space-y-1 text-sm">
                  <span className="block font-medium">{t("quota.pick")}</span>
                  <select name="quota" defaultValue={a.quota ?? ""} className="h-10 border border-[#AEB7C0] bg-white px-2">
                    <option value="">{t("quota.none")}</option>
                    {quotas.list.map((r) => <option key={r.kind} value={r.kind}>{t(`quota.kinds.${r.kind}`)}</option>)}
                  </select>
                </label>
              )}
              {quotas.twins && (
                <label className="space-y-1 text-sm">
                  <span className="block font-medium">{t("quota.twinField")}</span>
                  <input name="twin" defaultValue={a.twinAppNo ?? ""} placeholder="2027-0012" className="h-10 w-40 border border-[#AEB7C0] bg-white px-2 font-mono" />
                </label>
              )}
              <button type="submit" className="inline-flex h-10 items-center bg-[var(--site-main)] px-4 text-sm font-semibold text-white hover:bg-[var(--site-deep)]">{t("quota.save")}</button>
            </form>
          )}
        </section>
      )}

      {/* The papers (T10.4): what the class asks for; upload a photo or scan, or bring it */}
      {docs && docs.rows.length > 0 && (
        <section aria-labelledby="docs-title" className="mt-8 print:hidden" id="docs">
          <h2 id="docs-title" className="text-2xl font-bold">{t("docs.title")}</h2>
          <p className="mt-1 text-sm text-[#2E3A46]">{t("docs.hint")}</p>
          {docLanded && (
            <p role="status" className={`mt-3 border-l-4 p-3 text-sm ${docLanded === "ok" ? "border-[var(--site-main)] bg-[var(--site-tint)]" : "border-[#B54708] bg-[#FFFAEB]"}`} id="doc-landed" data-landed={docLanded}>
              {t.has(`docs.landed.${docLanded}`) ? t(`docs.landed.${docLanded}`) : t("docs.landed.type")}
            </p>
          )}
          <ul className="mt-4 divide-y border border-[#E2E6EA]">
            {docs.rows.map((r) => (
              <li key={r.kind} className="space-y-2 p-4" data-doc={r.kind} data-doc-state={r.fileKey ? "uploaded" : "missing"}>
                <p className="font-semibold">
                  {t(`docs.kinds.${r.kind}`)}
                  <span className={`ml-2 text-xs font-normal ${r.need === "REQUIRED" ? "text-[#7A271A]" : "text-[#56616D]"}`}>{t(`docs.need.${r.need}`)}</span>
                </p>
                <p className="text-sm text-[#2E3A46]">
                  {r.seenAt ? t("docs.seen") : r.fileKey && r.uploadedAt ? t("docs.uploaded", { when: when(r.uploadedAt) }) : t("docs.missing")}
                </p>
                {docs.canUpload && !r.seenAt && (
                  <form action={`/api/admission/docs/${encodeURIComponent(token)}`} method="post" encType="multipart/form-data" className="flex flex-wrap items-center gap-2">
                    <input type="hidden" name="kind" value={r.kind} />
                    <input type="file" name="file" accept="image/jpeg,image/png,image/webp,application/pdf" required className="max-w-full text-sm" aria-label={t(`docs.kinds.${r.kind}`)} />
                    <button type="submit" className="inline-flex h-9 items-center bg-[var(--site-main)] px-4 text-sm font-semibold text-white hover:bg-[var(--site-deep)]">{r.fileKey ? t("docs.replace") : t("docs.upload")}</button>
                  </form>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* The admission fee (T10.3): a chosen child's class's one-time fees, online */}
      {admitFee?.on && admitFee.fee.lines.length > 0 && (a.status === "SELECTED" || admitFee.paid) && (
        <section aria-labelledby="admit-pay-title" className="mt-8 print:hidden" id="admit-pay-section">
          <h2 id="admit-pay-title" className="text-2xl font-bold">{t("admitPay.title", { amount: taka(admitFee.paid?.amount ?? admitFee.fee.total) })}</h2>
          <ul className="mt-3 divide-y border border-[#E2E6EA] text-sm" id="admit-fee-lines">
            {admitFee.fee.lines.map((l) => (
              <li key={l.feeTypeId} className="flex justify-between p-2"><span>{bn ? l.nameBn : l.nameEn}</span><span className="tabular-nums">{taka(l.amount)}</span></li>
            ))}
          </ul>
          {admitFee.paid ? (
            <p className="mt-3 flex items-center gap-1.5 text-sm font-semibold text-[var(--site-main)]" id="admit-fee-paid">
              <CheckCircle2 className="size-4" />{admitFee.paid.verifiedAt ? t("admitPay.paidBy", { method: t(`pay.methods.${admitFee.paid.method}`), when: when(admitFee.paid.verifiedAt) }) : t("admitPay.confirmed")}
            </p>
          ) : admitFee.late ? (
            <p className="mt-3 text-sm font-medium text-[#7A271A]" id="admit-fee-late">{t("admitPay.late")}</p>
          ) : admitFee.canPay ? (
            <div className="mt-4">
              <FeePay token={token} appNo={a.appNo} amount={taka(admitFee.fee.total)} gateways={admitGateways} cash={settings?.cashEnabled ?? true} instructions={settings?.instructions ?? null} kind="admission" />
            </div>
          ) : null}
          <p className="mt-3 text-sm text-[#2E3A46]">{t("admitPay.papers")}</p>
        </section>
      )}

      <div className="mt-6 flex flex-wrap items-center gap-3 print:hidden">
        <a href={`/admission/a/${a.token}/form`} className="inline-flex h-10 items-center gap-1.5 bg-[var(--site-main)] px-4 text-sm font-semibold text-white hover:bg-[var(--site-deep)]" id="copy-download">
          <Download className="size-4" />{t("downloadForm")}
        </a>
        <PrintButton label={t("print")} />
        <Link href="/admission" className="text-sm text-[var(--site-main)] underline underline-offset-4">{t("allCirculars")}</Link>
      </div>
    </SiteFrame>
  );
}
