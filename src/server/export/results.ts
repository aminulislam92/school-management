// Result lists as Excel (US-7.6, T4.11): /api/export/result-sheet?batch=24&list=tabulation|merit|meritAll|failed&section=12
// Same rows as the page and the PDF (server/results/sheets.ts). In the tabulation every
// subject gets two columns (marks, grade) so the file can be sorted and filtered.
import "server-only";
import type { Role } from "@prisma/client";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import type { SchoolDb } from "@/server/db/school-db";
import { sheetData, sheetKindOf } from "@/server/results/sheets-data";
import type { XlsxCell, XlsxColumn, XlsxInput } from "./xlsx";

type Params = Record<string, string | string[] | undefined>;
type School = { id: number; code: string; nameBn: string; nameEn: string };
type User = { id: number; roles: readonly Role[] };
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

/** null when the batch isn't found or this user may not see it. */
export async function resultSheetWorkbook(sdb: SchoolDb, school: School, user: User, params: Params, now = new Date()) {
  const t = await getTranslations("resultSheets");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  const kind = sheetKindOf(one(params.list));
  const batchId = Number(one(params.batch));
  const section = Number(one(params.section));
  const data = Number.isInteger(batchId) && batchId > 0 ? await sheetData(sdb, user, batchId, Number.isInteger(section) && section > 0 ? section : undefined, now) : null;
  if (!data) return null;
  const name = (x: { nameBn: string | null; nameEn: string }) => (bn && x.nameBn ? x.nameBn : x.nameEn);
  const b = data.d.batch;
  const title = `${name(school)} — ${t(`titles.${kind}`)}`;
  const line = `${name(b.class)} · ${b.kind === "FINAL" ? t("finalResult") : b.exam?.name} · ${t("session")} ${b.session.name} · ${t("section")}: ${data.section ?? t("allSections")}${data.draft ? ` · ${t("draft")}` : ""}`;
  const made = t("made", { when: format.dateTime(now, { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Dhaka" }) });
  const gpa = (r: { graded: boolean; gpa: number }) => (r.graded ? r.gpa : null);
  const outcome = (passed: boolean) => (passed ? t("passed") : t("failed"));

  let columns: XlsxColumn[];
  let rows: XlsxCell[][];
  if (kind === "tabulation") {
    const tb = data.tabulation;
    columns = [
      { header: t("section"), width: 7 }, { header: t("roll"), width: 6, kind: "number" }, { header: t("studentId"), width: 11, kind: "text" }, { header: t("student"), width: 24 },
      ...tb.subjects.flatMap((s): XlsxColumn[] => [{ header: `${name(s)} (${s.code})${s.extra ? ` — ${t("notCounted")}` : ""}`, width: 10, kind: "number" }, { header: t("grade"), width: 6 }]),
      { header: t("total"), width: 8, kind: "number" }, { header: t("gpa"), width: 6, kind: "number" }, { header: t("grade"), width: 6 }, { header: t("result"), width: 10 }, { header: t("merit"), width: 7, kind: "number" },
    ];
    rows = tb.rows.map((r) => [
      r.section, r.roll, r.studentCode, name(r),
      ...r.cells.flatMap((c): XlsxCell[] => (c === null ? [null, null] : [c.absent ? t("absent") : c.missing ? t("missing") : c.obtained, c.letter + (c.fourth ? ` (${t("fourth")})` : "")])),
      r.total, gpa(r), r.letter, outcome(r.passed), r.merit,
    ]);
  } else if (kind === "merit" || kind === "meritAll") {
    const all = kind === "meritAll";
    columns = [
      { header: t("merit"), width: 7, kind: "number" }, { header: t("sectionMerit"), width: 8, kind: "number" }, { header: t("studentId"), width: 11, kind: "text" }, { header: t("student"), width: 24 },
      { header: t("section"), width: 7 }, { header: t("roll"), width: 6, kind: "number" }, { header: t("total"), width: 8, kind: "number" }, { header: t("gpa"), width: 6, kind: "number" }, { header: t("grade"), width: 6 },
      ...(all ? ([{ header: t("result"), width: 10 }, { header: t("failedCount"), width: 9, kind: "number" }] as XlsxColumn[]) : []),
    ];
    rows = data[kind].map((r) => [r.merit, r.sectionMerit, r.studentCode, name(r), r.section, r.roll, r.total, gpa(r), r.letter, ...(all ? [outcome(r.passed), r.passed ? null : r.failedCount] : [])]);
  } else {
    columns = [
      { header: t("merit"), width: 7, kind: "number" }, { header: t("sectionMerit"), width: 8, kind: "number" }, { header: t("section"), width: 7 }, { header: t("roll"), width: 6, kind: "number" }, { header: t("studentId"), width: 11, kind: "text" }, { header: t("student"), width: 24 },
      { header: t("total"), width: 8, kind: "number" }, { header: t("failedCount"), width: 9, kind: "number" }, { header: t("failedIn"), width: 50 },
    ];
    rows = data.failed.map((r) => [r.merit, r.sectionMerit, r.section, r.roll, r.studentCode, name(r), r.total, r.failedCount, r.subjects.map((s) => `${name(s)} (${s.code})${s.absent ? ` — ${t("absent")}` : s.missing ? ` — ${t("missing")}` : ""}`).join(", ")]);
  }
  const table: XlsxInput = { sheetName: t(`titles.${kind}`), title, subtitle: [line, t("count", { n: rows.length }), made], columns, rows };
  const file = `${school.code}-${kind}-${b.session.name}-${b.class.nameEn}${data.section ? `-${data.section}` : ""}`.replace(/[^\w.-]+/g, "-");
  return { table, fileName: file };
}
