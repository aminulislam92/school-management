// A school's SMS credits month by month (US-0.4, T6.3): bought (and paid), used — split by
// kind of SMS — given back for failed ones, and corrections. Server component: used on the
// super admin's school page and on the school's own /admin/sms/logs.
import { getFormatter, getTranslations } from "next-intl/server";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { MonthUsage } from "@/server/sms/usage";

export async function CreditUsage({ usage, showPaid = true, id = "credit-usage" }: { usage: MonthUsage[]; showPaid?: boolean; id?: string }) {
  const t = await getTranslations("creditUsage");
  const tp = await getTranslations("smsPurpose");
  const format = await getFormatter();
  const n = (x: number) => format.number(x);
  const month = (m: string) => format.dateTime(new Date(`${m}-15T00:00:00Z`), { month: "short", year: "numeric", timeZone: "UTC" });
  const taka = (s: string) => format.number(Number(s), { style: "currency", currency: "BDT", maximumFractionDigits: 2 });
  const signed = (x: number) => (x > 0 ? `+${n(x)}` : x < 0 ? `−${n(-x)}` : "—");

  return (
    <div className="overflow-x-auto rounded-md border">
      <Table id={id}>
        <TableHeader>
          <TableRow>
            <TableHead>{t("month")}</TableHead>
            <TableHead className="text-right">{t("bought")}</TableHead>
            <TableHead className="text-right">{t("used")}</TableHead>
            <TableHead>{t("forWhat")}</TableHead>
            <TableHead className="text-right">{t("refunded")}</TableHead>
            <TableHead className="text-right">{t("adjusted")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {usage.map((u) => {
            const parts = Object.entries(u.byPurpose).filter(([, c]) => c > 0).sort((a, b) => b[1] - a[1]);
            return (
              <TableRow key={u.month} data-month={u.month} className="align-top">
                <TableCell className="whitespace-nowrap">{month(u.month)}</TableCell>
                <TableCell className="text-right tabular-nums">
                  {u.bought ? n(u.bought) : "—"}
                  {showPaid && u.bought > 0 && Number(u.paid) > 0 && <div className="text-xs text-muted-foreground">{taka(u.paid)}</div>}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {u.used ? n(u.used) : "—"}
                  {u.messages > 0 && <div className="text-xs text-muted-foreground">{t("messages", { n: u.messages })}</div>}
                </TableCell>
                <TableCell className="min-w-48 whitespace-normal text-xs text-muted-foreground">
                  {parts.length ? parts.map(([p, c]) => `${tp(p)} ${n(c)}`).join(" · ") : "—"}
                </TableCell>
                <TableCell className="text-right tabular-nums">{u.refunded ? n(u.refunded) : "—"}</TableCell>
                <TableCell className="text-right tabular-nums">{signed(u.adjusted)}</TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}
