// /admin/finance/grants — money given for a purpose (T21.3): what came in for each grant, what was
// spent from it and what is left; adding one, closing / reopening it (finance.setup). Seeing it:
// report.finance. Income is linked to a grant on /admin/finance/income; expenses in T21.4.
import { Suspense } from "react";
import Link from "next/link";
import { getFormatter, getTranslations } from "next-intl/server";
import { ArrowLeft } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { getSchoolDb } from "@/lib/tenant";
import { requirePermission } from "@/server/auth/dal";
import { can } from "@/server/auth/permissions";
import { listGrants } from "@/server/finance/income";
import { closeGrantAction } from "@/server/finance/income-actions";
import { GrantForm } from "./grant-form";

export default async function FinanceGrantsPage() {
  const t = await getTranslations("financeGrants");
  return (
    <div className="space-y-6">
      <div>
        <Link href="/admin/finance/income" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" />{t("back")}</Link>
        <h1 className="mt-2 text-2xl font-semibold">{t("title")}</h1>
        <p className="max-w-3xl text-sm text-muted-foreground">{t("hint")}</p>
      </div>
      <Suspense fallback={<Skeleton className="h-80 w-full max-w-6xl" />}>
        <Grants />
      </Suspense>
    </div>
  );
}

async function Grants() {
  const user = await requirePermission("report.finance");
  const t = await getTranslations("financeGrants");
  const format = await getFormatter();
  const { sdb } = await getSchoolDb();
  const grants = await listGrants(sdb);
  const setup = can(user.roles, "finance.setup");
  const money = (m: string) => `${Number(m) < 0 ? "−" : ""}৳${format.number(Math.abs(Number(m)), { maximumFractionDigits: 2 })}`;
  return (
    <div className="grid max-w-6xl gap-6 lg:grid-cols-[1fr_20rem]">
      {grants.length === 0 ? (
        <p className="h-fit rounded-lg border border-dashed p-6 text-sm text-muted-foreground">{t("none")}</p>
      ) : (
        <div className="overflow-x-auto rounded-md border">
          <Table id="grants-table">
            <TableHeader>
              <TableRow>
                <TableHead>{t("fields.title")}</TableHead>
                <TableHead className="text-right">{t("received")}</TableHead>
                <TableHead className="text-right">{t("spent")}</TableHead>
                <TableHead className="text-right">{t("left")}</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {grants.map((g) => (
                <TableRow key={g.id} className={g.isClosed ? "text-muted-foreground" : undefined} data-grant={g.id}>
                  <TableCell className="text-sm">
                    <span className="font-medium">{g.title}</span>{g.isClosed && <Badge variant="secondary" className="ms-2">{t("closed")}</Badge>}
                    {(g.giver || g.purpose) && <div className="text-xs text-muted-foreground">{[g.giver, g.purpose].filter(Boolean).join(" · ")}</div>}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{money(g.received)}</TableCell>
                  <TableCell className="text-right tabular-nums">{money(g.spent)}</TableCell>
                  <TableCell className={`text-right font-semibold tabular-nums ${Number(g.left) < 0 ? "text-destructive" : ""}`}>{money(g.left)}</TableCell>
                  <TableCell>
                    {setup && (
                      <form action={closeGrantAction}>
                        <input type="hidden" name="id" value={g.id} />
                        <input type="hidden" name="closed" value={g.isClosed ? "0" : "1"} />
                        <Button type="submit" size="sm" variant="ghost">{g.isClosed ? t("reopen") : t("close")}</Button>
                      </form>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      {setup && (
        <Card className="h-fit">
          <CardHeader><CardTitle className="text-base">{t("addTitle")}</CardTitle></CardHeader>
          <CardContent><GrantForm /></CardContent>
        </Card>
      )}
    </div>
  );
}
