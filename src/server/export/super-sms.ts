// The super admin's SMS money report as Excel / PDF (T6.3): the same month and numbers as
// /super/sms/report?month=… — per school: SMS parts, earned at the credit price, real cost,
// profit, cash for credits, credits left; the total at the bottom.
import "server-only";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { isMonth, monthOf, smsMoneyReport } from "@/server/super/sms-report";
import type { XlsxInput } from "./xlsx";

type Params = Record<string, string | string[] | undefined>;

export async function smsMoneyWorkbook(params: Params, now = new Date()): Promise<{ table: XlsxInput; fileName: string }> {
  const t = await getTranslations("smsMoney");
  const te = await getTranslations("exportFiles");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  const asked = Array.isArray(params.month) ? params.month[0] : (params.month ?? "");
  const month = isMonth(asked) ? asked : monthOf(now);
  const r = await smsMoneyReport(month);
  const tk = (paisa: number) => Math.round(paisa) / 100;
  const tot = r.total;
  const monthName = format.dateTime(new Date(`${month}-15T00:00:00Z`), { month: "long", year: "numeric", timeZone: "UTC" });
  return {
    table: {
      sheetName: month,
      title: `${t("title")} — ${monthName}`,
      subtitle: [
        `${t("tiles.parts")}: ${format.number(tot.parts)} · ${t("tiles.earned")}: ৳${format.number(tk(tot.earned))} · ${t("tiles.cost")}: ৳${format.number(tk(tot.cost))} · ${t("tiles.profit")}: ৳${format.number(tk(tot.profit))} · ${t("tiles.cash")}: ৳${format.number(tk(tot.cash))}`,
        te("made", { when: format.dateTime(now, { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Dhaka" }) }),
      ],
      columns: [
        { header: t("school"), width: 28 },
        { header: t("cols.code"), width: 10, kind: "text" },
        { header: t("cols.parts"), width: 9, kind: "number" },
        { header: `${t("cols.phones")} %`, width: 8, kind: "number" },
        { header: `${t("cols.earned")} ৳`, width: 11, kind: "number" },
        { header: `${t("cols.cost")} ৳`, width: 11, kind: "number" },
        { header: `${t("cols.profit")} ৳`, width: 11, kind: "number" },
        { header: `${t("cols.cash")} ৳`, width: 11, kind: "number" },
        { header: t("cols.balance"), width: 10, kind: "number" },
      ],
      rows: [
        ...r.rows.map((x) => [
          bn ? x.school.nameBn : x.school.nameEn, x.school.code, x.parts, x.parts ? Math.round((x.phoneParts * 100) / x.parts) : null,
          tk(x.earned), tk(x.cost), tk(x.profit), tk(x.cash), x.school.setting?.smsCreditBalance ?? 0,
        ]),
        [t("total"), null, tot.parts, tot.parts ? Math.round((tot.phoneParts * 100) / tot.parts) : null, tk(tot.earned), tk(tot.cost), tk(tot.profit), tk(tot.cash), null],
      ],
    },
    fileName: `sms-money-${month}`,
  };
}
