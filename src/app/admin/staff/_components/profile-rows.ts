// The staff profile's list lines in words (T11.2), shared by the office's tabs and the staff
// member's own page (T11.5): each row with its text, its form values, and the actions it is bound to.
import "server-only";
import { getFormatter, getTranslations } from "next-intl/server";
import type { Profile } from "@/server/staff/profile";
import type { ProfileState } from "@/server/staff/profile-actions";
import type { Row, RowKind } from "./profile-forms";

type Bound = (id: number) => { edit: (p: ProfileState, f: FormData) => Promise<ProfileState>; remove: () => Promise<ProfileState> };

/** A saved place → the address picker's field names (present.division …). */
export const placeValues = (side: "present" | "permanent", place: unknown) =>
  place && typeof place === "object" ? Object.fromEntries(Object.entries(place as Record<string, unknown>).map(([k, x]) => [`${side}.${k}`, String(x ?? "")])) : {};

const s = (x: string | number | null | undefined) => (x === null || x === undefined ? "" : String(x));

/** The address form's starting values. */
export const addressValues = (p: Pick<Profile, "presentAddress" | "permanentAddress" | "presentPlace" | "permanentPlace">) => ({
  presentAddress: s(p.presentAddress), permanentAddress: s(p.permanentAddress), ...placeValues("present", p.presentPlace), ...placeValues("permanent", p.permanentPlace),
});

/** "GPA 5.00", "1st division" … for an exam's result. */
export async function resultWords() {
  const t = await getTranslations("staffProfile");
  const format = await getFormatter();
  const n = (x: number) => format.number(x, { useGrouping: false });
  return (kind: string, r: string, outOf: number | null) =>
    kind === "DIVISION" ? t("divisionN", { n: Number(r) }) : kind === "CLASS" ? t("classN", { n: Number(r) }) : kind === "GPA" ? `GPA ${format.number(Number(r), { minimumFractionDigits: 2 })}` : kind === "CGPA" ? `CGPA ${format.number(Number(r), { minimumFractionDigits: 2 })} / ${n(outOf ?? 4)}` : r;
}

export async function profileRows(p: Profile, kind: RowKind, bound: Bound): Promise<Row[]> {
  const t = await getTranslations("staffProfile");
  const format = await getFormatter();
  const n = (x: number) => format.number(x, { useGrouping: false });
  const date = (ymd: string | null) => (ymd ? format.dateTime(new Date(`${ymd}T00:00:00Z`), { dateStyle: "medium", timeZone: "UTC" }) : null);
  const result = await resultWords();
  const period = (from: string | null, to: string | null) => [date(from), to ? date(to) : from ? t("tillNow") : null].filter(Boolean).join(" – ");

  return kind === "education"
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
}
