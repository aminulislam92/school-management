// The finance reports (T21.6) — the same table on the page and in Excel / PDF
// (/api/export/finance?kind=…&from=…&to=…):
//   book   — an account's cash book / bank book: the opening balance on the first day, then each
//            movement in date order (fees summed per day, other income, approved expenses,
//            transfers) with the running balance, and the closing balance
//   heads  — income and expense by head for the period (fees as one line), and the difference
//   rp     — Receipts & Payments: all accounts' opening balance, receipts (fees, other income by
//            head), payments (expenses by head), the closing balance
//   grants — each grant: received and spent in the period, and what is left of it overall
//   donors — who gave how much (other income by giver) in the period
// Only VALID entries count, and only APPROVED expenses. Money is summed in paisa.
import "server-only";
import type { PaymentMethod, Prisma, Role } from "@prisma/client";
import type { DateTimeFormatOptions } from "next-intl";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { dateOnly, dhakaDayEnd, dhakaDayStart, toDhakaYmd, ymdOf } from "@/lib/dates";
import { amountText } from "@/lib/money";
import type { SchoolDb } from "@/server/db/school-db";
import type { XlsxCell, XlsxInput } from "@/server/export/xlsx";
import { fromPaisa, toPaisa } from "@/server/services/fees";
import { listAccounts, type AccountRow } from "./accounts";
import { fiscalRange, fiscalYearOf } from "./budget-rules";
import { headName } from "./heads-schema";
import { listGrants } from "./income";
import { dayBefore, parseReportQuery, type ReportQuery } from "./report-rules";

type Params = Record<string, string | string[] | undefined>;
const p = (v: Prisma.Decimal | null | undefined) => (v ? toPaisa(amountText(v)) : 0);
const money = (paisa: number) => Number(fromPaisa(paisa)); // a number for the sheet (shown with 2 decimals)

type Move = { date: string; ref: string; text: string; inP: number; outP: number };

/** An account's movements between two days (both included), oldest first. */
async function moves(sdb: SchoolDb, a: AccountRow, from: string, to: string, t: (k: string, v?: Record<string, string | number>) => string, bn: boolean): Promise<Move[]> {
  const methods = a.methods as PaymentMethod[];
  const day = { gte: dateOnly(from), lte: dateOnly(to) };
  const [fees, incomes, expenses, tin, tout] = await Promise.all([
    methods.length ? sdb.payment.findMany({ where: { status: "VALID", method: { in: methods }, paidAt: { gte: dhakaDayStart(from), lte: dhakaDayEnd(to) } }, select: { paidAt: true, amount: true } }) : [],
    sdb.otherIncome.findMany({ where: { status: "VALID", date: day, OR: [{ accountId: a.id }, ...(methods.length ? [{ accountId: null, method: { in: methods } }] : [])] }, select: { date: true, receiptNo: true, amount: true, fromName: true, head: { select: { nameBn: true, nameEn: true } } } }),
    sdb.expense.findMany({ where: { status: "VALID", approval: "APPROVED", date: day, OR: [{ accountId: a.id }, ...(methods.length ? [{ accountId: null, method: { in: methods } }] : [])] }, select: { id: true, date: true, category: true, description: true, voucherNo: true, amount: true } }),
    sdb.accountTransfer.findMany({ where: { status: "VALID", toId: a.id, date: day }, select: { id: true, date: true, amount: true, note: true, from: { select: { name: true } } } }),
    sdb.accountTransfer.findMany({ where: { status: "VALID", fromId: a.id, date: day }, select: { id: true, date: true, amount: true, note: true, to: { select: { name: true } } } }),
  ]);
  const feeDays = new Map<string, { n: number; p: number }>();
  for (const f of fees) {
    const d = toDhakaYmd(f.paidAt);
    const x = feeDays.get(d) ?? { n: 0, p: 0 };
    feeDays.set(d, { n: x.n + 1, p: x.p + p(f.amount) });
  }
  const out: Move[] = [
    ...[...feeDays].map(([date, x]) => ({ date, ref: "", text: t("lines.fees", { n: x.n }), inP: x.p, outP: 0 })),
    ...incomes.map((i) => ({ date: ymdOf(i.date), ref: i.receiptNo, text: `${headName(i.head, bn)} — ${i.fromName}`, inP: p(i.amount), outP: 0 })),
    ...tin.map((x) => ({ date: ymdOf(x.date), ref: `T-${x.id}`, text: t("lines.from", { account: x.from.name }) + (x.note ? ` — ${x.note}` : ""), inP: p(x.amount), outP: 0 })),
    ...expenses.map((e) => ({ date: ymdOf(e.date), ref: e.voucherNo ? `#${e.voucherNo}` : `E-${e.id}`, text: e.description ? `${e.category} — ${e.description}` : e.category, inP: 0, outP: p(e.amount) })),
    ...tout.map((x) => ({ date: ymdOf(x.date), ref: `T-${x.id}`, text: t("lines.to", { account: x.to.name }) + (x.note ? ` — ${x.note}` : ""), inP: 0, outP: p(x.amount) })),
  ];
  return out.sort((x, y) => (x.date < y.date ? -1 : x.date > y.date ? 1 : y.inP - x.inP));
}

/** An account's balance at the end of a day (its opening balance before its opening date: 0). */
async function balanceAt(sdb: SchoolDb, a: AccountRow, day: string, t: (k: string) => string, bn: boolean): Promise<number> {
  if (day < a.openingDate) return 0;
  const m = await moves(sdb, a, a.openingDate, day, t, bn);
  return toPaisa(a.openingBalance) + m.reduce((s, x) => s + x.inP - x.outP, 0);
}

/** The report for this query as a table (title, lines, columns, rows), or null when what was asked isn't there. */
/** The words and date formatting a report needs. Pages and exports take the request's language; tests pass their own. */
export type ReportIntl = {
  t: (key: string, values?: Record<string, string | number>) => string;
  te: (key: string, values?: Record<string, string | number>) => string;
  format: { dateTime: (d: Date, o: DateTimeFormatOptions) => string };
  bn: boolean;
};

async function requestIntl(): Promise<ReportIntl> {
  const [t, te, format, locale] = await Promise.all([getTranslations("financeReports"), getTranslations("exportFiles"), getFormatter(), getLocale()]);
  return { t: (k, v) => t(k, v), te: (k, v) => te(k, v), format: { dateTime: (d, o) => format.dateTime(d, o) }, bn: locale === "bn" };
}

export async function financeReport(sdb: SchoolDb, school: { nameBn: string; nameEn: string }, q: ReportQuery, now = new Date(), intl?: ReportIntl): Promise<{ table: XlsxInput; fileName: string } | null> {
  const { t, te, format, bn } = intl ?? (await requestIntl());
  const tt = (k: string, v?: Record<string, string | number>) => t(k, v);
  const dayText = (ymd: string) => format.dateTime(new Date(`${ymd}T00:00:00Z`), { dateStyle: "medium", timeZone: "UTC" });
  const head = `${bn ? school.nameBn : school.nameEn} — `;
  const period = t("period", { from: dayText(q.from), to: dayText(q.to) });
  const made = te("made", { when: format.dateTime(now, { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Dhaka" }) });
  const day = { gte: dateOnly(q.from), lte: dateOnly(q.to) };
  const fileName = `finance-${q.kind}-${q.from}-${q.to}`;

  if (q.kind === "book") {
    const a = (await listAccounts(sdb)).find((x) => x.id === q.account);
    if (!a) return null;
    const start = q.from < a.openingDate ? a.openingDate : q.from;
    const opening = start === a.openingDate ? toPaisa(a.openingBalance) : await balanceAt(sdb, a, dayBefore(start), tt, bn);
    const list = start <= q.to ? await moves(sdb, a, start, q.to, tt, bn) : [];
    let run = opening;
    const rows: XlsxCell[][] = [[start, "", t("lines.opening"), null, null, money(opening)]];
    for (const m of list) {
      run += m.inP - m.outP;
      rows.push([m.date, m.ref, m.text, m.inP ? money(m.inP) : null, m.outP ? money(m.outP) : null, money(run)]);
    }
    const tin = list.reduce((s, m) => s + m.inP, 0);
    const tout = list.reduce((s, m) => s + m.outP, 0);
    rows.push([q.to, "", t("lines.closing"), money(tin), money(tout), money(run)]);
    return {
      fileName: `${fileName}-${a.id}`,
      table: {
        sheetName: t(`kinds.book${a.kind === "CASH" ? "Cash" : "Bank"}`),
        title: `${head}${t(`kinds.book${a.kind === "CASH" ? "Cash" : "Bank"}`)}: ${a.name}${a.accountLast4 ? ` (••${a.accountLast4})` : ""}`,
        subtitle: [period, made],
        columns: [
          { header: t("cols.date"), width: 12, kind: "text" }, { header: t("cols.ref"), width: 14, kind: "text" }, { header: t("cols.text"), width: 40 },
          { header: t("cols.in"), width: 13, kind: "number" }, { header: t("cols.out"), width: 13, kind: "number" }, { header: t("cols.balance"), width: 14, kind: "number" },
        ],
        rows,
      },
    };
  }

  if (q.kind === "heads" || q.kind === "rp") {
    const [heads, fees, got, spent] = await Promise.all([
      sdb.financeHead.findMany({ orderBy: [{ sortOrder: "asc" }, { id: "asc" }], select: { id: true, kind: true, nameBn: true, nameEn: true } }),
      sdb.payment.aggregate({ where: { status: "VALID", paidAt: { gte: dhakaDayStart(q.from), lte: dhakaDayEnd(q.to) } }, _sum: { amount: true } }),
      sdb.otherIncome.groupBy({ by: ["headId"], where: { status: "VALID", date: day }, _sum: { amount: true } }),
      sdb.expense.groupBy({ by: ["headId"], where: { status: "VALID", approval: "APPROVED", date: day }, _sum: { amount: true } }),
    ]);
    const incomeRows = got.map((g) => ({ name: headName(heads.find((h) => h.id === g.headId) ?? { nameBn: "—", nameEn: null }, bn), p: p(g._sum.amount) })).sort((x, y) => y.p - x.p);
    const unlinked = spent.find((s) => s.headId === null);
    const expenseRows = [
      ...spent.filter((s) => s.headId !== null).map((s) => ({ name: headName(heads.find((h) => h.id === s.headId) ?? { nameBn: "—", nameEn: null }, bn), p: p(s._sum.amount) })),
      ...(unlinked ? [{ name: t("lines.noHead"), p: p(unlinked._sum.amount) }] : []),
    ].sort((x, y) => y.p - x.p);
    const feeP = p(fees._sum.amount);
    const inTotal = feeP + incomeRows.reduce((s, r) => s + r.p, 0);
    const outTotal = expenseRows.reduce((s, r) => s + r.p, 0);
    const rows: XlsxCell[][] = [];
    let opening = 0;
    if (q.kind === "rp") {
      const accounts = (await listAccounts(sdb)).filter((a) => a.isActive);
      for (const a of accounts) opening += await balanceAt(sdb, a, dayBefore(q.from), tt, bn);
      rows.push([t("sections.opening"), null, money(opening)]);
    }
    rows.push([t("sections.receipts"), null, null], [t("lines.feesTotal"), money(feeP), null]);
    for (const r of incomeRows) rows.push([r.name, money(r.p), null]);
    rows.push([t("sections.totalReceipts"), null, money(inTotal)], [t("sections.payments"), null, null]);
    for (const r of expenseRows) rows.push([r.name, money(r.p), null]);
    rows.push([t("sections.totalPayments"), null, money(outTotal)]);
    if (q.kind === "rp") rows.push([t("sections.closing"), null, money(opening + inTotal - outTotal)]);
    else rows.push([t(inTotal >= outTotal ? "sections.surplus" : "sections.deficit"), null, money(Math.abs(inTotal - outTotal))]);
    return {
      fileName,
      table: {
        sheetName: t(`kinds.${q.kind}`),
        title: `${head}${t(`kinds.${q.kind}`)}`,
        subtitle: [period, ...(q.kind === "rp" ? [t("rpNote")] : []), made],
        columns: [{ header: t("cols.item"), width: 40 }, { header: t("cols.amount"), width: 15, kind: "number" }, { header: t("cols.total"), width: 15, kind: "number" }],
        rows,
      },
    };
  }

  if (q.kind === "grants") {
    const [all, ins, outs] = await Promise.all([
      listGrants(sdb),
      sdb.otherIncome.groupBy({ by: ["grantId"], where: { status: "VALID", grantId: { not: null }, date: day }, _sum: { amount: true } }),
      sdb.expense.groupBy({ by: ["grantId"], where: { status: "VALID", approval: "APPROVED", grantId: { not: null }, date: day }, _sum: { amount: true } }),
    ]);
    const of = (rows: typeof ins, id: number) => p(rows.find((r) => r.grantId === id)?._sum.amount);
    return {
      fileName,
      table: {
        sheetName: t("kinds.grants"),
        title: `${head}${t("kinds.grants")}`,
        subtitle: [period, t("grantsNote"), made],
        columns: [
          { header: t("cols.grant"), width: 32 }, { header: t("cols.giver"), width: 22 }, { header: t("cols.received"), width: 14, kind: "number" },
          { header: t("cols.spent"), width: 14, kind: "number" }, { header: t("cols.left"), width: 14, kind: "number" }, { header: t("cols.state"), width: 10 },
        ],
        rows: all.map((g) => [g.title + (g.purpose ? ` — ${g.purpose}` : ""), g.giver, money(of(ins, g.id)), money(of(outs, g.id)), Number(g.left), g.isClosed ? t("closed") : t("open")]),
      },
    };
  }

  // donors
  const byGiver = await sdb.otherIncome.groupBy({ by: ["fromName", "fromPhone"], where: { status: "VALID", date: day }, _sum: { amount: true }, _count: { _all: true } });
  const rows = byGiver.map((g) => ({ name: g.fromName, phone: g.fromPhone, n: g._count._all, p: p(g._sum.amount) })).sort((x, y) => y.p - x.p);
  return {
    fileName,
    table: {
      sheetName: t("kinds.donors"),
      title: `${head}${t("kinds.donors")}`,
      subtitle: [period, made],
      columns: [{ header: t("cols.giver"), width: 32 }, { header: t("cols.phone"), width: 15, kind: "text" }, { header: t("cols.times"), width: 8, kind: "number" }, { header: t("cols.amount"), width: 15, kind: "number" }],
      rows: [...rows.map((r) => [r.name, r.phone, r.n, money(r.p)]), [t("cols.total"), null, rows.reduce((s, r) => s + r.n, 0), money(rows.reduce((s, r) => s + r.p, 0))]],
    },
  };
}

/** The export's entry (/api/export/finance?kind=…): the same table. */
export async function financeReportWorkbook(sdb: SchoolDb, school: { id: number; nameBn: string; nameEn: string }, _user: { id: number; roles: readonly Role[] }, params: Params, now = new Date()) {
  const today = toDhakaYmd(now);
  return financeReport(sdb, school, parseReportQuery(params, today, fiscalRange(fiscalYearOf(today)).first), now);
}
