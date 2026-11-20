// /admin/admission/[id]/selection?class=<seat> — choosing the children of one class (T6.11):
// exam marks, the lottery / merit run and its lists, publishing, the waiting list afterwards,
// and admitting the chosen as students.
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { ArrowLeft, ExternalLink } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "cn";
import { getSchoolDb } from "@/lib/tenant";
import { requirePermission } from "@/server/auth/dal";
import { getCircular } from "@/server/admission/circulars";
import { closedFor, selectionBoard } from "@/server/admission/selection";
import {
  admitSelectedAction, callNextAction, cancelSelectedAction, examSmsAction, giveExamRollsAction, lapseAndCallAction, publishResultAction, resendResultSmsAction, runSelectionAction, saveExamMarksAction,
  saveExamRoomsAction, saveExamScheduleAction, saveExamSubjectsAction, setAdmitByAction, setAdmitFeeOnlineAction, undoSelectionAction,
} from "@/server/admission/selection-actions";
import { dhakaLocalInput } from "@/server/admission/admission-schema";
import { addDays, dateOnly, toDhakaYmd, ymdOf } from "@/lib/dates";
import { CALLED_DAYS, deadlineState, lapsed } from "@/server/services/admission-deadline";
import { seatFeePreview } from "@/server/admission/admission-fee";
import { docsFor, readSeatDocs, requiredNotSeen } from "@/server/admission/admission-docs-schema";
import { gatewaysReady, paySettings } from "@/server/admission/payments";
import { seatPlaces } from "@/server/admission/admission-exam";
import { capacity, marksInOrder, readExamSubjects, readRooms, roomsText, subjectsText } from "@/server/services/admission-exam-plan";
import { AdmitAllForm, AdmitByForm, AdmitFeeToggle, CallNextForm, CancelForm, ExamListForm, ExamScheduleForm, LapseForm, MarksForm, OneClick, PublishForm, RollsButton, RunForm } from "../../_components/selection-forms";

type Params = Promise<{ id: string }>;
type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default function SelectionPage({ params, searchParams }: { params: Params; searchParams: SearchParams }) {
  // the id is read inside Suspense (the back link too): the page's shell stays instant
  return (
    <div className="max-w-5xl space-y-4">
      <Suspense fallback={<Skeleton className="h-[40rem] w-full" />}>
        <Selection params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

const STATUS_STYLE: Record<string, string> = {
  SELECTED: "border-emerald-600/50 bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300",
  WAITING: "border-amber-500/50 text-amber-800 dark:text-amber-300",
  NOT_SELECTED: "text-muted-foreground",
  ADMITTED: "border-sky-500/50 text-sky-800 dark:text-sky-300",
  PAID: "",
};

async function Selection({ params, searchParams }: { params: Params; searchParams: SearchParams }) {
  await requirePermission("admission.manage");
  const { sdb } = await getSchoolDb();
  const circularId = Number((await params).id);
  const c = Number.isInteger(circularId) && circularId > 0 ? await getCircular(sdb, circularId) : null;
  if (!c) notFound();
  if (c.seats.length === 0) notFound();
  const wanted = Number((await searchParams).class);
  const seatId = c.seats.find((s) => s.id === wanted)?.id ?? c.seats[0].id;
  const board = await selectionBoard(sdb, c.id, seatId);
  if (!board) notFound();
  const { seat, rows } = board;
  const t = await getTranslations("admissionSelect");
  const ts = await getTranslations("apply.statuses");
  const to = await getTranslations("onlineAdmission");
  const tq = await getTranslations("admissionQuota");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  await connection();
  const closed = closedFor(seat, new Date());
  const today = toDhakaYmd(new Date());
  const calledBy = addDays(today, CALLED_DAYS);
  const overdue = lapsed(rows, today);
  const day = (ymd: string) => format.dateTime(dateOnly(ymd), { day: "numeric", month: "long", timeZone: "UTC" });
  const taka = (x: string) => format.number(Number(x), { style: "currency", currency: "BDT", maximumFractionDigits: 2 });
  const published = !!seat.resultAt;
  const feePreview = published ? await seatFeePreview(sdb, seat.id) : null;
  const gateways = published ? gatewaysReady(await paySettings(sdb)) : [];
  // T10.7: the test's rooms (where each roll sits) and subjects
  const examRooms = readRooms(seat.examRooms);
  const examSubjects = readExamSubjects(seat.examSubjects);
  const places = seat.selection === "EXAM" && !published ? await seatPlaces(sdb, seat.id, examRooms) : null;
  const placeOf = (roll: number | null) => {
    const p = roll === null ? undefined : places?.get(roll);
    return p ? t("exam.seatAt", { room: p.room, seat: p.seat }) : null;
  };
  const name = (x: { nameBn: string; nameEn: string }) => (bn ? x.nameBn : x.nameEn);
  const accepted = rows.filter((r) => r.status !== "ADMITTED");
  const nextWaiting = rows.find((r) => r.status === "WAITING")?.appNo ?? null;
  const sections = await sdb.section.findMany({ where: { classId: seat.classId, isActive: true }, orderBy: { name: "asc" }, select: { id: true, name: true, group: { select: { nameBn: true, nameEn: true } } } });
  const stageOf = (s: { selectedAt: Date | null; resultAt: Date | null }) => (s.resultAt ? "published" : s.selectedAt ? "chosen" : "notRun");
  const score = (r: (typeof rows)[number]) =>
    seat.selection === "MERIT" ? r.sscGpa ?? "—" : seat.selection === "EXAM" ? (r.examAbsent ? t("absent") : r.examMarks === null ? "—" : format.number(Number(r.examMarks))) : null;
  let waitPlace = 0;

  return (
    <div className="space-y-4">
      <Link href={`/admin/admission/${c.id}`} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" />{t("back")}</Link>
      <div>
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{c.title} · {to("sessionN", { name: c.session.name })}</p>
      </div>

      <nav aria-label={t("pickClass")} className="flex flex-wrap gap-1">
        {c.seats.map((s) => (
          <Link key={s.id} href={`/admin/admission/${c.id}/selection?class=${s.id}`} aria-current={s.id === seat.id ? "page" : undefined} className={cn(buttonVariants({ variant: s.id === seat.id ? "secondary" : "ghost", size: "sm" }))} data-class-tab={s.id}>
            {name(s.class)}
            <span className="text-xs text-muted-foreground">{t(`stages.${stageOf(s)}`)}</span>
          </Link>
        ))}
      </nav>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{name(seat.class)} — {to(`selections.${seat.selection}`)}</CardTitle>
          <CardDescription>{t(`howHints.${seat.selection}`)}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2 text-sm">
          <p>{t("facts", { seats: seat.seats, accepted: rows.length })}</p>
          {!closed && <p className="rounded-md bg-amber-50 p-2 text-amber-900 dark:bg-amber-950 dark:text-amber-100" id="still-open">{t("stillOpenHint")}</p>}
          {!published && (board.unpaid > 0 || board.pendingTrx > 0) && (
            <p className="rounded-md bg-amber-50 p-2 text-amber-900 dark:bg-amber-950 dark:text-amber-100" id="unpaid-warning">
              {t("unpaidHint", { unpaid: board.unpaid, trx: board.pendingTrx })}{" "}
              <Link href={`/admin/admission/${c.id}/applications?class=${seat.id}&status=SUBMITTED`} className="underline underline-offset-4">{t("seeThem")}</Link>
            </p>
          )}
          {!published && board.lateAccepted > 0 && <p className="rounded-md bg-amber-50 p-2 text-amber-900 dark:bg-amber-950 dark:text-amber-100" id="late-accepted">{t("lateAccepted", { n: board.lateAccepted })}</p>}
        </CardContent>
      </Card>

      {seat.selection === "EXAM" && !published && (
        <Card id="exam-card">
          <CardHeader>
            <CardTitle className="text-base">{t("exam.title")}</CardTitle>
            <CardDescription>{t("exam.hint")}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <ExamScheduleForm
              action={saveExamScheduleAction.bind(null, seat.id)}
              values={{ examAt: seat.examAt ? dhakaLocalInput(seat.examAt) : "", examPlace: seat.examPlace ?? "", examNote: seat.examNote ?? "" }}
            />
            {seat.examAt && (
              <div className="flex flex-wrap items-start gap-3 border-t pt-4">
                <RollsButton action={giveExamRollsAction.bind(null, seat.id)} waiting={accepted.filter((r) => r.examRoll === null).length} />
                {accepted.some((r) => r.examRoll !== null) && (
                  <>
                    <a href={`/api/pdf/admission-cards/${seat.id}`} target="_blank" rel="noopener" className={buttonVariants({ size: "sm", variant: "outline" })} id="exam-cards-pdf">
                      <ExternalLink className="size-4" />{t("exam.cardsPdf", { n: accepted.filter((r) => r.examRoll !== null).length })}
                    </a>
                    <OneClick action={examSmsAction.bind(null, seat.id)} label={t("exam.sms")} id="exam-sms" />
                  </>
                )}
              </div>
            )}
            {seat.examAt && <p className="text-xs text-muted-foreground">{t("exam.parentsHint")}</p>}
            {seat.examAt && (
              <div className="grid gap-6 border-t pt-4 md:grid-cols-2" id="exam-plan">
                <div className="space-y-2">
                  <p className="text-sm font-medium">{t("exam.roomsTitle")}</p>
                  <ExamListForm action={saveExamRoomsAction.bind(null, seat.id)} kind="rooms" initial={roomsText(examRooms)} />
                  {examRooms.length > 0 && places && (
                    <>
                      <p className="text-xs text-muted-foreground" id="exam-capacity">{t("exam.capacity", { rooms: examRooms.length, seats: capacity(examRooms), rolled: places.rolled })}</p>
                      {places.short > 0 && <p role="alert" className="text-sm text-destructive" id="exam-short">{t("exam.roomsShortNow", { n: places.short })}</p>}
                      {places.rolled > 0 && (
                        <div className="flex flex-wrap gap-2">
                          <a href={`/api/pdf/admission-seat-plan/${seat.id}`} target="_blank" rel="noopener" className={buttonVariants({ size: "sm", variant: "outline" })} id="exam-seat-plan-pdf">
                            <ExternalLink className="size-4" />{t("exam.seatPlanPdf")}
                          </a>
                          <a href={`/api/pdf/admission-seat-plan/${seat.id}?sheet=attendance`} target="_blank" rel="noopener" className={buttonVariants({ size: "sm", variant: "outline" })} id="exam-attendance-pdf">
                            <ExternalLink className="size-4" />{t("exam.attendancePdf")}
                          </a>
                        </div>
                      )}
                    </>
                  )}
                </div>
                <div className="space-y-2">
                  <p className="text-sm font-medium">{t("exam.subjectsTitle")}</p>
                  <ExamListForm action={saveExamSubjectsAction.bind(null, seat.id)} kind="subjects" initial={subjectsText(examSubjects)} />
                  {examSubjects.length === 0 && <p className="text-xs text-muted-foreground">{t("exam.totalOnly")}</p>}
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {seat.selection === "EXAM" && !published && accepted.length > 0 && (
        <Card>
          <CardHeader><CardTitle className="text-base">{t("marksTitle")}</CardTitle></CardHeader>
          <CardContent>
            <MarksForm
              action={saveExamMarksAction.bind(null, seat.id)}
              subjects={examSubjects}
              rows={[...accepted]
                .sort((a, b) => (a.examRoll ?? 1e9) - (b.examRoll ?? 1e9) || a.appNo.localeCompare(b.appNo))
                .map((r) => ({
                  id: r.id, appNo: r.appNo, roll: r.examRoll === null ? null : format.number(r.examRoll), place: placeOf(r.examRoll), name: name(r),
                  marks: r.examMarks, absent: r.examAbsent, subjects: marksInOrder(examSubjects, r.examSubjectMarks),
                }))}
            />
          </CardContent>
        </Card>
      )}

      {!published && (
        <Card>
          <CardHeader><CardTitle className="text-base">{t("runTitle")}</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            {closed && accepted.length > 0 ? (
              <RunForm action={runSelectionAction.bind(null, seat.id)} again={!!seat.selectedAt} waitlist={Math.min(seat.seats, Math.max(0, accepted.length - seat.seats))} />
            ) : (
              <p className="text-sm text-muted-foreground">{accepted.length === 0 ? t("nobody") : t("closeFirst")}</p>
            )}
            {seat.selectedAt && <OneClick action={undoSelectionAction.bind(null, seat.id)} label={t("undo")} variant="ghost" id="undo-select" />}
          </CardContent>
        </Card>
      )}

      {seat.selectedAt && (
        <Card id="result-lists">
          <CardHeader>
            <CardTitle className="text-base">{t(published ? "resultTitle" : "draftTitle")}</CardTitle>
            <CardDescription>
              {published ? t("publishedOn", { when: format.dateTime(seat.resultAt!, { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Dhaka" }) }) : t("draftHint")}
              {seat.lotterySeed && <> · {t("lotteryCode")}: <span className="font-mono" id="lottery-code">{seat.lotterySeed}</span></>}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="overflow-x-auto rounded-md border">
              <table className="w-full text-sm">
                <thead className="bg-muted/50 text-left">
                  <tr>
                    <th className="px-3 py-2 text-right font-medium">{t("place")}</th>
                    <th className="px-3 py-2 font-medium">{t("appNo")}</th>
                    <th className="px-3 py-2 font-medium">{t("child")}</th>
                    {seat.selection !== "LOTTERY" && <th className="px-3 py-2 text-right font-medium">{t(seat.selection === "EXAM" ? "marks" : "gpa")}</th>}
                    <th className="px-3 py-2 font-medium">{t("result")}</th>
                    <th className="px-3 py-2" />
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.id} className="border-t align-top" data-app={r.appNo} data-status={r.status}>
                      <td className="px-3 py-2 text-right tabular-nums">{r.meritPos === null ? "—" : format.number(r.meritPos)}</td>
                      <td className="px-3 py-2 font-mono"><Link href={`/admin/admission/${c.id}/applications/${r.id}`} className="underline-offset-4 hover:underline">{r.appNo}</Link></td>
                      <td className="px-3 py-2">
                        {name(r)}
                        <span className="block text-xs text-muted-foreground">{r.fatherName}{r.group ? ` · ${name(r.group)}` : ""}</span>
                        {(r.quota || r.selectedVia || r.twinAppNo) && (
                          <span className="block text-xs text-muted-foreground" data-quota={r.quota ?? ""} data-via={r.selectedVia ?? ""}>
                            {r.quota && <>{tq(`kinds.${r.quota}`)}{r.quotaRefused ? ` (${tq("refused")})` : ""}</>}
                            {r.twinAppNo && <> · {tq("twinOf", { appNo: r.twinAppNo })}</>}
                            {r.selectedVia && <> · <span className="font-medium text-foreground">{tq("via", { how: r.selectedVia === "TWIN" ? tq("twinSeat") : tq(`kinds.${r.selectedVia}`) })}</span></>}
                          </span>
                        )}
                        {r.decisionNote && r.status === "NOT_SELECTED" && <span className="block text-xs text-destructive">{r.decisionNote}</span>}
                        {published && r.status === "SELECTED" && (() => {
                          const missing = requiredNotSeen(docsFor(readSeatDocs(seat.docs), r), r.documents);
                          return missing.length > 0 && <span className="block text-xs text-amber-700 dark:text-amber-400" data-docs-missing={missing.length}>{t("docsMissing", { n: missing.length })}</span>;
                        })()}
                        {published && r.status === "SELECTED" && r.confirmedAt && (
                          <span className="block text-xs font-medium text-emerald-700 dark:text-emerald-400" data-confirmed>{t("fee.confirmed")}</span>
                        )}
                        {published && r.status === "SELECTED" && !r.confirmedAt && r.admitBy && (() => {
                          const st = deadlineState(r.admitBy, today);
                          return (
                            <span className={cn("block text-xs", st === "over" ? "font-medium text-destructive" : st === "lastDay" || st === "soon" ? "text-amber-700 dark:text-amber-400" : "text-muted-foreground")} data-deadline={st}>
                              {t(`deadline.${st}`, { day: day(r.admitBy) })}
                            </span>
                          );
                        })()}
                      </td>
                      {seat.selection !== "LOTTERY" && <td className="px-3 py-2 text-right tabular-nums">{score(r)}</td>}
                      <td className="px-3 py-2">
                        <Badge variant="outline" className={STATUS_STYLE[r.status] ?? ""}>
                          {ts(r.status)}{r.status === "WAITING" ? ` ${format.number(++waitPlace)}` : ""}
                        </Badge>
                      </td>
                      <td className="px-3 py-2 text-right">
                        {published && r.status === "SELECTED" && (
                          <div className="flex flex-col items-end gap-1">
                            <Link href={`/admin/students/new?application=${r.id}`} className={buttonVariants({ size: "sm", variant: "outline" })} data-admit={r.appNo}>{t("admitOne")}</Link>
                            <CancelForm action={cancelSelectedAction.bind(null, r.id)} appNo={r.appNo} />
                          </div>
                        )}
                        {published && r.status === "WAITING" && <CancelForm action={cancelSelectedAction.bind(null, r.id)} appNo={r.appNo} />}
                        {r.student && <Link href={`/admin/students/${r.student.id}`} className="font-mono text-xs underline-offset-4 hover:underline">{r.student.studentCode}</Link>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}

      {seat.selectedAt && !published && (
        <Card>
          <CardHeader><CardTitle className="text-base">{t("publishTitle")}</CardTitle></CardHeader>
          <CardContent><PublishForm action={publishResultAction.bind(null, seat.id)} /></CardContent>
        </Card>
      )}

      {published && (
        <>
          <Card>
            <CardHeader><CardTitle className="text-base">{t("afterTitle")}</CardTitle></CardHeader>
            <CardContent className="space-y-4 text-sm">
              {seat.resultNote && <p className="whitespace-pre-line rounded-md bg-muted/50 p-3">{seat.resultNote}</p>}
              <div className="flex flex-wrap items-start gap-3">
                <Link href={`/admission/${c.id}/result/${seat.id}`} target="_blank" className={buttonVariants({ size: "sm", variant: "outline" })} id="see-result"><ExternalLink className="size-3.5" />{t("seeOnSite")}</Link>
                <OneClick action={resendResultSmsAction.bind(null, seat.id)} label={t("resendSms")} id="resend-sms" />
              </div>
              <p className="text-xs text-muted-foreground">{t("resendHint")}</p>
              <AdmitByForm action={setAdmitByAction.bind(null, seat.id)} initial={seat.admitBy ? ymdOf(seat.admitBy) : ""} />
              <CallNextForm action={callNextAction.bind(null, seat.id)} next={nextWaiting} calledBy={calledBy} />
            </CardContent>
          </Card>
          {feePreview && (
            <Card id="admit-fee-card">
              <CardHeader>
                <CardTitle className="text-base">{t("fee.title")}</CardTitle>
                <CardDescription>{t(feePreview.on ? "fee.onHint" : "fee.offHint")}</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3 text-sm">
                {feePreview.rows.map((row, i) => (
                  <div key={i} data-fee-group={row.group ? name(row.group) : ""}>
                    {row.group && <p className="font-medium">{name(row.group)}</p>}
                    {row.lines.length === 0 ? (
                      <p className="text-muted-foreground">{t("fee.none")}</p>
                    ) : (
                      <p>
                        {row.lines.map((l) => `${name(l)} ${taka(l.amount)}`).join(" + ")} = <span className="font-semibold">{taka(row.total)}</span>
                      </p>
                    )}
                  </div>
                ))}
                <p className="text-xs text-muted-foreground">{t("fee.setupHint")} <Link href="/admin/fees/structures" className="underline underline-offset-4">{t("fee.setupLink")}</Link></p>
                {gateways.length === 0 && <p className="rounded-md bg-amber-50 p-2 text-amber-900 dark:bg-amber-950 dark:text-amber-100" id="no-gateway">{t("fee.noGateway")} <Link href="/admin/admission/payment" className="underline underline-offset-4">{t("fee.gatewayLink")}</Link></p>}
                <AdmitFeeToggle action={setAdmitFeeOnlineAction.bind(null, seat.id)} on={feePreview.on} disabled={gateways.length === 0 || feePreview.rows.every((r) => r.lines.length === 0)} />
              </CardContent>
            </Card>
          )}
          {overdue.length > 0 && (
            <Card className="border-destructive/40" id="lapsed-card">
              <CardHeader>
                <CardTitle className="text-base">{t("lapsedTitle", { n: overdue.length })}</CardTitle>
                <CardDescription>{overdue.map((r) => r.appNo).join(", ")}</CardDescription>
              </CardHeader>
              <CardContent>
                <LapseForm action={lapseAndCallAction.bind(null, seat.id)} lapsedCount={overdue.length} waitingCount={rows.filter((r) => r.status === "WAITING").length} calledBy={calledBy} />
              </CardContent>
            </Card>
          )}
          {/* stays after everyone is admitted, so the form can say how it went */}
          {rows.some((r) => r.status === "SELECTED" || r.status === "ADMITTED") && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">{t("admitTitle")}</CardTitle>
                <CardDescription>{t("admitHint")}</CardDescription>
              </CardHeader>
              <CardContent>
                <AdmitAllForm action={admitSelectedAction.bind(null, seat.id)} sections={sections.map((s) => ({ id: s.id, name: s.group ? `${s.name} (${name(s.group)})` : s.name }))} />
              </CardContent>
            </Card>
          )}
        </>
      )}
    </div>
  );
}
