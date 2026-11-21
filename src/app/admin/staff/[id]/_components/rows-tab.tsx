// One list tab of the staff profile (T11.2): exams passed, trainings, or earlier jobs — each row with
// its words for the list and its own bound save / remove actions.
import { getFormatter, getTranslations } from "next-intl/server";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { removeRowAction, saveRowAction } from "@/server/staff/profile-actions";
import { RowsEditor, type Row, type RowKind } from "../../_components/profile-forms";
import { loadProfile, ProfileHead } from "./profile-page";

export async function RowsTab({ params, kind }: { params: Promise<{ id: string }>; kind: RowKind }) {
  const { p } = await loadProfile(params);
  const t = await getTranslations("staffProfile");
  const format = await getFormatter();
  const n = (x: number) => format.number(x, { useGrouping: false });
  const date = (ymd: string | null) => (ymd ? format.dateTime(new Date(`${ymd}T00:00:00Z`), { dateStyle: "medium", timeZone: "UTC" }) : null);
  const s = (x: string | number | null | undefined) => (x === null || x === undefined ? "" : String(x));
  const result = (kind: string, r: string, outOf: number | null) =>
    kind === "DIVISION" ? t("divisionN", { n: Number(r) }) : kind === "CLASS" ? t("classN", { n: Number(r) }) : kind === "GPA" ? `GPA ${format.number(Number(r), { minimumFractionDigits: 2 })}` : kind === "CGPA" ? `CGPA ${format.number(Number(r), { minimumFractionDigits: 2 })} / ${n(outOf ?? 4)}` : r;
  const period = (from: string | null, to: string | null) => [date(from), to ? date(to) : from ? t("tillNow") : null].filter(Boolean).join(" – ");
  const bound = (id: number) => ({ edit: saveRowAction.bind(null, p.id, kind, id), remove: removeRowAction.bind(null, p.id, kind, id) });

  const rows: Row[] =
    kind === "education"
      ? p.educations.map((e) => ({
          id: e.id, ...bound(e.id),
          text: `${e.exam}${e.subject ? ` (${e.subject})` : ""} · ${n(e.year)}`,
          sub: `${e.institution} · ${result(e.resultKind, e.result, e.outOf)}`,
          values: { exam: e.exam, institution: e.institution, subject: s(e.subject), year: String(e.year), resultKind: e.resultKind, result: e.result, outOf: s(e.outOf) },
        }))
      : kind === "training"
        ? p.trainings.map((x) => ({
            id: x.id, ...bound(x.id),
            text: x.title,
            sub: [x.organizer, x.fromDate ? (x.toDate && x.toDate !== x.fromDate ? `${date(x.fromDate)} – ${date(x.toDate)}` : date(x.fromDate)) : null, x.days ? t("daysN", { n: x.days }) : null].filter(Boolean).join(" · "),
            values: { title: x.title, organizer: s(x.organizer), fromDate: s(x.fromDate), toDate: s(x.toDate), days: s(x.days) },
          }))
        : p.experiences.map((x) => ({
            id: x.id, ...bound(x.id),
            text: `${x.designation} · ${x.institution}`,
            sub: period(x.fromDate, x.toDate),
            values: { institution: x.institution, designation: x.designation, fromDate: x.fromDate, toDate: s(x.toDate) },
          }));

  return (
    <>
      <ProfileHead p={p} />
      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t(`${kind}Title`)}</CardTitle>
          <CardDescription>{t(`${kind}Hint`)}</CardDescription>
        </CardHeader>
        <CardContent>
          <RowsEditor key={rows.map((r) => r.id).join(",")} kind={kind} rows={rows} addAction={saveRowAction.bind(null, p.id, kind, 0)} />
        </CardContent>
      </Card>
    </>
  );
}
