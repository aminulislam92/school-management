// The library's reports as one table (T16.7): the page shows it, /api/export/library?kind=…
// gives it as Excel (or with &format=pdf, a PDF). Books out, late (with the fine so far), most
// read (a period), lost books; members with / without / with an expired card (a class, a section,
// all students or the staff), lost and replaced cards; what is still owed (only for those who see
// money: report.finance). The caller checks library.manage.
import "server-only";
import type { Role } from "@prisma/client";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { toDhakaYmd } from "@/lib/dates";
import { can } from "@/server/auth/permissions";
import type { SchoolDb } from "@/server/db/school-db";
import { libraryOwed, loansOut, lostBooks, lostCards, memberCardsReport, mostRead } from "@/server/library/reports";
import { type LibraryReportQuery, parseLibraryReport } from "@/server/services/library-report";
import type { XlsxCell, XlsxColumn, XlsxInput } from "./xlsx";

type Params = Record<string, string | string[] | undefined>;
const day = (ymd: string | null) => (ymd ? new Date(`${ymd}T00:00:00Z`) : null);
const taka = (m: string | null) => (m === null ? null : Number(m));

/** May this person see the dues report (money)? */
export const seesLibraryMoney = (roles: readonly Role[]) => can(roles, "report.finance");

/** The report as a table, or null when it isn't this person's to see. */
export async function libraryReportTable(sdb: SchoolDb, school: { nameBn: string; nameEn: string }, roles: readonly Role[], q: LibraryReportQuery, today: string, now = new Date()): Promise<XlsxInput | null> {
  if (q.kind === "dues" && !seesLibraryMoney(roles)) return null;
  const t = await getTranslations("libraryReports");
  const te = await getTranslations("exportFiles");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  const c = (key: string, width: number, kind?: XlsxColumn["kind"]): XlsxColumn => ({ header: t(`cols.${key}`), width, kind });
  const state = (s: string | null) => t(`states.${s ?? "NONE"}`);
  const lines: string[] = [];
  let columns: XlsxColumn[];
  let rows: XlsxCell[][];
  let more = false;

  switch (q.kind) {
    case "out":
    case "late": {
      const r = await loansOut(sdb, today, bn, q.kind === "late");
      more = r.more;
      columns = [c("accession", 11, "text"), c("title", 30), c("member", 22), c("detail", 26), c("card", 15, "text"), ...(q.kind === "out" ? [c("issued", 12, "date")] : []), c("due", 12, "date"), c("late", 8, "number"), ...(q.kind === "late" ? [c("fine", 10, "number")] : [])];
      rows = r.rows.map((l) => [l.accessionNo, l.title, l.member, l.detail, l.card, ...(q.kind === "out" ? [day(l.issuedOn)] : []), day(l.dueOn), l.late || null, ...(q.kind === "late" ? [taka(l.fine)] : [])]);
      if (q.kind === "late") lines.push(t("lateNote"));
      break;
    }
    case "popular": {
      const r = await mostRead(sdb, q.from, q.to);
      more = r.more;
      const d = (ymd: string) => format.dateTime(day(ymd)!, { dateStyle: "medium", timeZone: "UTC" });
      lines.push(t("period", { from: d(q.from), to: d(q.to) }));
      columns = [c("rank", 6, "number"), c("title", 36), c("author", 22), c("category", 16), c("times", 10, "number"), c("copies", 8, "number")];
      rows = r.rows.map((b, i) => [i + 1, b.title, b.author, b.category, b.times, b.copies]);
      break;
    }
    case "lost": {
      const r = await lostBooks(sdb, bn);
      more = r.more;
      columns = [c("accession", 11, "text"), c("title", 30), c("author", 20), c("shelf", 10), c("price", 10, "number"), c("since", 12, "date"), c("lastWith", 34)];
      rows = r.rows.map((x) => [x.accessionNo, x.title, x.author, x.shelf, taka(x.price), day(x.since), x.lastWith]);
      break;
    }
    case "cards": {
      const r = await memberCardsReport(sdb, q, today, bn);
      more = r.more;
      lines.push([await scopeLabel(sdb, q, bn, t), t(`cardFilters.${q.cards}`)].join(" · "));
      columns = [c("member", 24), c("detail", 28), c("card", 15, "text"), c("state", 14), c("expires", 12, "date")];
      rows = r.rows.map((x) => [x.member, x.detail, x.number, state(x.state), day(x.expiresOn)]);
      break;
    }
    case "lostCards": {
      const r = await lostCards(sdb, bn);
      more = r.more;
      columns = [c("card", 15, "text"), c("member", 22), c("detail", 26), c("state", 12), c("replacedBy", 15, "text"), c("on", 12, "date"), c("note", 24)];
      rows = r.rows.map((x) => [x.number, x.member, x.detail, state(x.status), x.replacedBy, day(x.on), x.note]);
      break;
    }
    case "dues": {
      const r = await libraryOwed(sdb, bn);
      more = r.more;
      lines.push(t("duesTotal", { amount: format.number(Number(r.total), { style: "currency", currency: "BDT", maximumFractionDigits: 2 }) }));
      columns = [c("member", 22), c("detail", 26), c("who", 10), c("description", 30), c("amount", 10, "number"), c("paid", 10, "number"), c("left", 10, "number"), c("on", 12, "date")];
      rows = r.rows.map((x) => [x.member, x.detail, t(x.staff ? "staff" : "student"), x.description, taka(x.amount), taka(x.paid), taka(x.left), day(x.on)]);
      break;
    }
  }

  return {
    sheetName: t(`kinds.${q.kind}`),
    title: `${bn ? school.nameBn : school.nameEn} — ${t(`kinds.${q.kind}`)}`,
    subtitle: [...lines, te("count", { n: rows.length }), more ? te("more", { n: rows.length }) : "", te("made", { when: format.dateTime(now, { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Dhaka" }) })].filter(Boolean),
    columns,
    rows,
  };
}

/** "Class Seven — A" / "Class Seven (all sections)" / "All students" / "Staff". */
async function scopeLabel(sdb: SchoolDb, q: LibraryReportQuery, bn: boolean, t: (key: string, values?: Record<string, string | number>) => string) {
  const name = (x: { nameBn: string | null; nameEn: string }) => (bn ? x.nameBn || x.nameEn : x.nameEn);
  if ("staff" in q.scope) return t("scopeStaff");
  if ("sectionId" in q.scope) {
    const s = await sdb.section.findFirst({ where: { id: q.scope.sectionId }, select: { name: true, class: { select: { nameBn: true, nameEn: true } } } });
    return s ? `${name(s.class)} — ${s.name}` : t("scopeAll");
  }
  if ("classId" in q.scope) {
    const k = await sdb.schoolClass.findFirst({ where: { id: q.scope.classId }, select: { nameBn: true, nameEn: true } });
    return k ? t("scopeClass", { cls: name(k) }) : t("scopeAll");
  }
  return t("scopeAll");
}

/** /api/export/library?kind=…: the same table as the page, as a file. */
export async function libraryReportWorkbook(sdb: SchoolDb, school: { id: number; nameBn: string; nameEn: string }, user: { id: number; roles: readonly Role[] }, params: Params, now = new Date()) {
  const today = toDhakaYmd(now);
  const q = parseLibraryReport(params, today);
  const table = await libraryReportTable(sdb, school, user.roles, q, today, now);
  return table ? { table, fileName: `library-${q.kind}-${today}` } : null;
}
