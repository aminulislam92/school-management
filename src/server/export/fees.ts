// Fee reports as Excel (US-6.8), from the same address and the same queries as
// /admin/fees/reports, so the file always matches the screen:
//   fee-collection — every receipt in the date range (void ones marked, not counted)
//   fee-dues       — who still owes what
//   fee-late       — late fee waivers in the date range, with the totals on top
import "server-only";
import type { Role } from "@prisma/client";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { dhakaDayEnd, dhakaDayStart, toDhakaYmd } from "@/lib/dates";
import { amountText } from "@/lib/money";
import type { SchoolDb } from "@/server/db/school-db";
import { parseFeeReportQuery } from "@/server/fees/report-query";
import { collectionReport, duesReport, lateFeeReport, personName } from "@/server/fees/reports";
import { listSessions } from "@/server/students/list";
import { buildXlsx } from "./xlsx";

type Params = Record<string, string | string[] | undefined>;
type School = { id: number; code: string; nameBn: string; nameEn: string };
type User = { id: number; roles: readonly Role[] };

async function common(params: Params, now: Date) {
  const t = await getTranslations("feeReports");
  const tm = await getTranslations("receipt.methods");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  const q = parseFeeReportQuery(params, toDhakaYmd(now));
  const day = (ymd: string) => format.dateTime(new Date(`${ymd}T00:00:00Z`), { dateStyle: "medium", timeZone: "UTC" });
  const money = (m: string) => `৳${format.number(Number(m), { maximumFractionDigits: 2 })}`;
  const name = (x: { nameBn: string; nameEn: string }) => (bn ? x.nameBn : x.nameEn);
  const made = t("excel.made", { when: format.dateTime(now, { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Dhaka" }) });
  const range = q.from === q.to ? day(q.from) : `${day(q.from)} – ${day(q.to)}`;
  return { t, tm, q, money, name, made, range };
}
const num = (m: string) => Number(amountText(m));

export async function feeCollectionWorkbook(sdb: SchoolDb, school: School, _user: User, params: Params, now = new Date()) {
  const { t, tm, q, money, name, made, range } = await common(params, now);
  const [report, receipts] = await Promise.all([
    collectionReport(sdb, q),
    sdb.payment.findMany({
      where: { paidAt: { gte: dhakaDayStart(q.from), lte: dhakaDayEnd(q.to) } },
      orderBy: [{ paidAt: "asc" }, { id: "asc" }],
      select: {
        receiptNo: true, paidAt: true, amount: true, method: true, trxId: true, status: true,
        allocations: { select: { lateAmount: true } },
        collectedBy: { select: { email: true, phone: true, staff: { select: { nameBn: true, nameEn: true } } } },
        enrollment: { select: { roll: true, class: { select: { nameBn: true, nameEn: true } }, section: { select: { name: true } }, student: { select: { studentCode: true, nameBn: true, nameEn: true } } } },
      },
    }),
  ]);
  const buffer = await buildXlsx({
    sheetName: t("views.collection"),
    title: `${name(school)} — ${t("views.collection")}`,
    subtitle: [range, t("excel.collectionLine", { n: report.count, total: money(report.total), late: money(report.late), voids: report.voidCount }), made],
    columns: [
      { header: t("cols.receiptNo"), width: 15, kind: "text" },
      { header: t("cols.date"), width: 17 },
      { header: t("cols.studentId"), width: 11, kind: "text" },
      { header: t("cols.student"), width: 24 },
      { header: t("cols.class"), width: 18 },
      { header: t("cols.method"), width: 10 },
      { header: t("cols.trxId"), width: 14, kind: "text" },
      { header: t("cols.collector"), width: 18 },
      { header: t("cols.amount"), width: 11, kind: "number" },
      { header: t("cols.lateFee"), width: 10, kind: "number" },
      { header: t("cols.status"), width: 9 },
    ],
    rows: receipts.map((r) => [
      r.receiptNo,
      toDhakaYmd(r.paidAt) + " " + r.paidAt.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Dhaka" }),
      r.enrollment.student.studentCode,
      name(r.enrollment.student),
      `${name(r.enrollment.class)} (${r.enrollment.section.name}) · ${r.enrollment.roll}`,
      tm(r.method),
      r.trxId,
      name(personName(r.collectedBy)),
      num(amountText(r.amount)),
      r.allocations.reduce((s, a) => s + Number(a.lateAmount), 0),
      r.status === "VOID" ? t("void") : t("valid"),
    ]),
  });
  return { buffer, fileName: `${school.code}-fee-collection-${q.from}${q.to !== q.from ? `-to-${q.to}` : ""}.xlsx` };
}

export async function feeDuesWorkbook(sdb: SchoolDb, school: School, _user: User, params: Params, now = new Date()) {
  const { t, q, money, name, made } = await common(params, now);
  const { sessions, viewingIds } = await listSessions(sdb, q.sessionId);
  const report = await duesReport(sdb, { sessionIds: viewingIds, classId: q.classId, sectionId: q.sectionId });
  const buffer = await buildXlsx({
    sheetName: t("views.dues"),
    title: `${name(school)} — ${t("views.dues")}`,
    subtitle: [
      sessions.filter((s) => viewingIds.includes(s.id)).map((s) => s.name).join(", "),
      t("excel.duesLine", { n: report.rows.length, total: money(report.total), late: money(report.late) }),
      made,
    ],
    columns: [
      { header: t("cols.studentId"), width: 11, kind: "text" },
      { header: t("cols.student"), width: 24 },
      { header: t("cols.class"), width: 14 },
      { header: t("cols.section"), width: 8 },
      { header: t("cols.roll"), width: 6, kind: "number" },
      { header: t("cols.phone"), width: 13, kind: "text" },
      { header: t("cols.months"), width: 40 },
      { header: t("cols.fee"), width: 10, kind: "number" },
      { header: t("cols.lateFee"), width: 10, kind: "number" },
      { header: t("cols.due"), width: 11, kind: "number" },
    ],
    rows: report.rows.map((r) => [r.studentCode, name(r) + (r.left ? ` (${t("left")})` : ""), name(r.class), r.section, r.roll, r.phone, r.months.join(", "), num(r.fee), num(r.late), num(r.due)]),
  });
  return { buffer, fileName: `${school.code}-fee-dues-${toDhakaYmd(now)}.xlsx` };
}

export async function feeLateWorkbook(sdb: SchoolDb, school: School, _user: User, params: Params, now = new Date()) {
  const { t, q, money, name, made, range } = await common(params, now);
  const report = await lateFeeReport(sdb, q);
  const buffer = await buildXlsx({
    sheetName: t("views.late"),
    title: `${name(school)} — ${t("views.late")}`,
    subtitle: [range, t("excel.lateLine", { collected: money(report.collected), waived: money(report.waived), owed: money(report.owedNow) }), made],
    columns: [
      { header: t("cols.date"), width: 12, kind: "text" },
      { header: t("cols.studentId"), width: 11, kind: "text" },
      { header: t("cols.student"), width: 24 },
      { header: t("cols.class"), width: 18 },
      { header: t("cols.invoice"), width: 26 },
      { header: t("cols.waived"), width: 10, kind: "number" },
      { header: t("cols.reason"), width: 30 },
      { header: t("cols.by"), width: 18 },
    ],
    rows: report.waivers.map((w) => [
      toDhakaYmd(w.at), w.student.studentCode, name(w.student), `${name(w.student.class)} (${w.student.section}) · ${w.student.roll}`,
      w.invoice, num(w.amount), w.reason, w.by ? name(w.by) : null,
    ]),
  });
  return { buffer, fileName: `${school.code}-late-fees-${q.from}${q.to !== q.from ? `-to-${q.to}` : ""}.xlsx` };
}
