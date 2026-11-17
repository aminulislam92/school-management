// The exam page's "Marks entry time" card (ADMIN, US-7.2): the deadline for teachers, and the
// extensions given to single teachers (running ones first, then the ones that ran out).
// Uses the current time, so the page renders it inside its own <Suspense>.
import { connection } from "next/server";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { SchoolDb } from "@/server/db/school-db";
import { grantExtensionAction, revokeExtensionAction, setMarksDeadlineAction } from "@/server/exams/marks-actions";
import { marksTimeOverview } from "@/server/exams/marks-time";
import { toDhakaInput } from "@/server/results/publish-time";
import { DeadlineForm, ExtensionForm, RevokeButton } from "./marks-time-forms";

export async function MarksTimeCard({ sdb, examId }: { sdb: SchoolDb; examId: number }) {
  const o = await marksTimeOverview(sdb, examId);
  if (!o) return null;
  await connection();
  const now = new Date();
  const t = await getTranslations("marksTime");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  const nm = (x: { nameBn: string | null; nameEn: string }) => (bn && x.nameBn ? x.nameBn : x.nameEn);
  const when = (d: Date) => format.dateTime(d, { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Dhaka" });
  const deadline = o.exam.marksDeadline;
  const closed = !!deadline && now > deadline;
  const tomorrow = `${toDhakaInput(new Date(now.getTime() + 86_400_000)).slice(0, 10)}T23:59`;
  const running = o.extensions.filter((x) => x.until > now);
  const over = o.extensions.filter((x) => x.until <= now).slice(0, 10);
  const sheetLabel = (x: (typeof o.extensions)[number]) =>
    x.section && x.examSubject ? `${nm(x.section.class)} (${x.section.name}) · ${nm(x.examSubject.subject)}` : t("wholeExam");

  return (
    <Card className="h-fit" id="marks-time">
      <CardHeader className="space-y-1">
        <CardTitle className="flex flex-wrap items-center gap-2 text-base">
          {t("title")}
          {deadline && <Badge variant={closed ? "secondary" : "outline"} id="deadline-badge">{closed ? t("closedBadge") : t("openBadge")}</Badge>}
        </CardTitle>
        <p className="text-xs text-muted-foreground">
          {deadline ? t(closed ? "closedSince" : "openUntil", { time: when(deadline) }) : t("noDeadline")}
        </p>
      </CardHeader>
      <CardContent className="space-y-5">
        <DeadlineForm action={setMarksDeadlineAction.bind(null, examId)} initial={deadline ? toDhakaInput(deadline) : ""} />

        <div className="space-y-3 border-t pt-4">
          <div>
            <p className="text-sm font-medium">{t("extensions")}</p>
            <p className="text-xs text-muted-foreground">{t("extensionsHint")}</p>
          </div>
          {running.length > 0 && (
            <ul className="space-y-2 text-sm" id="extensions-running">
              {running.map((x) => (
                <li key={x.id} className="rounded-md border p-2" data-extension={x.id}>
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <span className="font-medium">{nm(x.staff)}</span>
                    <RevokeButton action={revokeExtensionAction.bind(null, examId)} id={x.id} />
                  </div>
                  <p className="text-xs">{sheetLabel(x)} · {t("untilTime", { time: when(x.until) })}</p>
                  <p className="text-xs text-muted-foreground">{x.reason}</p>
                </li>
              ))}
            </ul>
          )}
          {o.teachers.length === 0 ? (
            <p className="text-xs text-muted-foreground">{t("noTeachers")}</p>
          ) : (
            <ExtensionForm
              action={grantExtensionAction.bind(null, examId)}
              defaultUntil={tomorrow}
              teachers={o.teachers.map((x) => ({
                id: x.id, name: nm(x.name),
                sheets: x.sheets.map((s) => ({ key: `${s.sectionId}:${s.examSubjectId}`, label: `${nm(s.class)} (${s.section}) · ${nm(s.subject)}` })),
              }))}
            />
          )}
          {over.length > 0 && (
            <details className="text-xs text-muted-foreground">
              <summary className="cursor-pointer">{t("ranOut", { n: over.length })}</summary>
              <ul className="mt-1 space-y-1">
                {over.map((x) => (
                  <li key={x.id}>{nm(x.staff)} · {sheetLabel(x)} · {when(x.until)} · {x.reason}</li>
                ))}
              </ul>
            </details>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
