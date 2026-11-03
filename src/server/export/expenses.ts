// One month's expenses as Excel (US-6.9), with the month's income / expense / balance on top —
// the same numbers as /admin/expenses?month=...
import "server-only";
import type { Role } from "@prisma/client";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { toDhakaYmd } from "@/lib/dates";
import type { SchoolDb } from "@/server/db/school-db";
import { incomeExpense, monthExpenses } from "@/server/expenses/expenses";
import { isYm } from "@/server/services/attendance";
import { buildXlsx } from "./xlsx";

type Params = Record<string, string | string[] | undefined>;

export async function expensesWorkbook(sdb: SchoolDb, school: { id: number; code: string; nameBn: string; nameEn: string }, _user: { id: number; roles: readonly Role[] }, params: Params, now = new Date()) {
  const t = await getTranslations("expenses");
  const tm = await getTranslations("receipt.methods");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  const name = (x: { nameBn: string; nameEn: string }) => (bn ? x.nameBn : x.nameEn);
  // −৳৫৫০ for a deficit, not ৳-৫৫০
  const money = (m: string) => `${Number(m) < 0 ? "−" : ""}৳${format.number(Math.abs(Number(m)), { maximumFractionDigits: 2 })}`;
  const thisMonth = toDhakaYmd(now).slice(0, 7);
  const raw = Array.isArray(params.month) ? params.month[0] : (params.month ?? "");
  const month = isYm(raw) && raw <= thisMonth ? raw : thisMonth;
  const [list, year] = await Promise.all([monthExpenses(sdb, month), incomeExpense(sdb, month, 1)]);
  const m = year.months[0];
  const buffer = await buildXlsx({
    sheetName: month,
    title: `${name(school)} — ${t("monthTitle", { month: format.dateTime(new Date(`${month}-01T00:00:00Z`), { month: "long", year: "numeric", timeZone: "UTC" }) })}`,
    subtitle: [
      `${t("income")}: ${money(m.income)} · ${t("expense")}: ${money(m.expense)} · ${t("balance")}: ${money(m.balance)}`,
      t("excelMade", { when: format.dateTime(now, { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Dhaka" }) }),
    ],
    columns: [
      { header: t("date"), width: 12, kind: "text" },
      { header: t("category"), width: 22 },
      { header: t("description"), width: 30 },
      { header: t("method"), width: 10 },
      { header: t("voucherNo"), width: 12, kind: "text" },
      { header: t("by"), width: 18 },
      { header: t("amount"), width: 11, kind: "number" },
      { header: t("status"), width: 22 },
    ],
    rows: [...list.rows].reverse().map((e) => [
      e.date, e.category, e.description, tm(e.method), e.voucherNo, name(e.createdBy), Number(e.amount),
      e.status === "VOID" ? `${t("voided")}: ${e.voidReason ?? ""}` : t("valid"),
    ]),
  });
  return { buffer, fileName: `${school.code}-expenses-${month}.xlsx` };
}
