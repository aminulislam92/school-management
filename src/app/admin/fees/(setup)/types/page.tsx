// /admin/fees/types — fee types: admission, session, monthly tuition, exam fee ... (US-6.1)
import { Suspense } from "react";
import Link from "next/link";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { getSchoolDb } from "@/lib/tenant";
import { requirePermission } from "@/server/auth/dal";
import { deleteFeeTypeAction, saveFeeTypeAction, setFeeTypeActiveAction } from "@/server/fees/fee-setup-actions";
import { listFeeTypes } from "@/server/fees/fee-types";
import { RowActionButton } from "../../../academic/_components/row-action-button";
import { FeeTypeForm } from "./fee-type-form";

export default async function FeeTypesPage() {
  const t = await getTranslations("feeTypes");
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("hint")}</p>
      </div>
      <Suspense fallback={<Skeleton className="h-80 w-full max-w-5xl" />}>
        <FeeTypes />
      </Suspense>
    </div>
  );
}

async function FeeTypes() {
  await requirePermission("fee.setup");
  const { sdb } = await getSchoolDb();
  const t = await getTranslations("feeTypes");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  const rows = await listFeeTypes(sdb);

  return (
    <div className="grid max-w-5xl gap-6 lg:grid-cols-[1fr_20rem]">
      <div className="overflow-x-auto rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("name")}</TableHead>
              <TableHead>{t("frequency")}</TableHead>
              <TableHead className="text-right">{t("amounts")}</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={r.id} data-fee-type={r.nameEn} className={r.isActive ? undefined : "text-muted-foreground"}>
                <TableCell>
                  <span className="font-medium">{bn ? r.nameBn : r.nameEn}</span>
                  <span className="ml-2 text-xs text-muted-foreground">{bn ? r.nameEn : r.nameBn}</span>
                  {!r.isActive && (
                    <Badge variant="outline" className="ml-2">
                      {t("off")}
                    </Badge>
                  )}
                </TableCell>
                <TableCell>
                  <Badge variant="secondary">{t(`frequencies.${r.frequency}`)}</Badge>
                </TableCell>
                <TableCell className="text-right tabular-nums">{format.number(r.amounts)}</TableCell>
                <TableCell>
                  <div className="flex flex-wrap items-center justify-end gap-1">
                    <Link href={`/admin/fees/types/${r.id}/edit`} className={buttonVariants({ variant: "ghost", size: "sm" })}>
                      {t("edit")}
                    </Link>
                    {r.isActive ? (
                      <RowActionButton key="off" action={setFeeTypeActiveAction} fields={{ id: r.id, active: "0" }} label={t("deactivate")} />
                    ) : (
                      <RowActionButton key="on" action={setFeeTypeActiveAction} fields={{ id: r.id, active: "1" }} label={t("activate")} />
                    )}
                    {!r.used && <RowActionButton action={deleteFeeTypeAction} fields={{ id: r.id }} label={t("delete")} confirmLabel={t("confirmDelete")} />}
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <Card>
        <CardHeader>
          <CardTitle>{t("addTitle")}</CardTitle>
          <CardDescription>{t("addHint")}</CardDescription>
        </CardHeader>
        <CardContent>
          <FeeTypeForm action={saveFeeTypeAction.bind(null, null)} initial={{ nameBn: "", nameEn: "", frequency: "MONTHLY" }} submitLabel={t("add")} />
        </CardContent>
      </Card>
    </div>
  );
}
