// /admin/library/settings — the library's rules (T16.2): the admin changes them (library.settings:
// fees and fines are money, logged); a librarian sees them.
import { Suspense } from "react";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { LibrarySettingsForm } from "@/components/library/settings-form";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { getSchoolDb } from "@/lib/tenant";
import { requirePermission } from "@/server/auth/dal";
import { can } from "@/server/auth/permissions";
import { getLibrarySettings } from "@/server/library/settings";
import { saveLibrarySettingsAction } from "@/server/library/settings-actions";

export default function LibrarySettingsPage() {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full max-w-3xl" />}>
      <Settings />
    </Suspense>
  );
}

async function Settings() {
  const user = await requirePermission("library.manage");
  const t = await getTranslations("librarySettings");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  const { sdb } = await getSchoolDb();
  const [s, classes] = await Promise.all([getLibrarySettings(sdb), sdb.schoolClass.findMany({ orderBy: { order: "asc" }, select: { id: true, nameBn: true, nameEn: true } })]);
  const name = (c: { nameBn: string | null; nameEn: string }) => (bn ? c.nameBn || c.nameEn : c.nameEn);
  const taka = (x: string) => format.number(Number(x), { style: "currency", currency: "BDT", maximumFractionDigits: 2 });
  const editable = can(user.roles, "library.settings");
  const saved: Record<string, string> = {
    cardMode: s.cardMode, validity: s.validity, validityMonths: String(s.validityMonths), cardFee: s.cardFee, lostCardFee: s.lostCardFee,
    finePerDay: s.finePerDay, staffFinePerDay: s.staffFinePerDay, studentLimit: String(s.studentLimit), staffLimit: String(s.staffLimit),
    studentLoanDays: String(s.studentLoanDays), staffLoanDays: String(s.staffLoanDays), overdueBlocks: s.overdueBlocks ? "on" : "", tcBlocks: s.tcBlocks ? "on" : "",
    ...Object.fromEntries(Object.entries(s.classLimits).map(([id, n]) => [`class:${id}`, String(n)])),
  };

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{editable ? t("hint") : t("hintReadOnly")}</p>
      </div>
      <Card>
        <CardContent className="pt-6">
          {editable ? (
            <LibrarySettingsForm action={saveLibrarySettingsAction} saved={saved} classes={classes.map((c) => ({ id: c.id, name: name(c) }))} />
          ) : (
            <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2" id="library-settings-view">
              <dt className="text-muted-foreground">{t("fields.cardMode")}</dt><dd>{t(`cardModes.${s.cardMode}`)}</dd>
              <dt className="text-muted-foreground">{t("fields.validity")}</dt><dd>{s.validity === "SESSION" ? t("validities.SESSION") : t("monthsN", { n: s.validityMonths })}</dd>
              <dt className="text-muted-foreground">{t("fields.cardFee")}</dt><dd>{taka(s.cardFee)}</dd>
              <dt className="text-muted-foreground">{t("fields.lostCardFee")}</dt><dd>{taka(s.lostCardFee)}</dd>
              <dt className="text-muted-foreground">{t("fields.studentLimit")}</dt><dd>{format.number(s.studentLimit)}</dd>
              <dt className="text-muted-foreground">{t("fields.staffLimit")}</dt><dd>{format.number(s.staffLimit)}</dd>
              <dt className="text-muted-foreground">{t("fields.studentLoanDays")}</dt><dd>{format.number(s.studentLoanDays)}</dd>
              <dt className="text-muted-foreground">{t("fields.staffLoanDays")}</dt><dd>{format.number(s.staffLoanDays)}</dd>
              <dt className="text-muted-foreground">{t("fields.finePerDay")}</dt><dd>{taka(s.finePerDay)}</dd>
              <dt className="text-muted-foreground">{t("fields.staffFinePerDay")}</dt><dd>{taka(s.staffFinePerDay)}</dd>
              <dt className="text-muted-foreground">{t("fields.overdueBlocks")}</dt><dd>{s.overdueBlocks ? t("yes") : t("no")}</dd>
              <dt className="text-muted-foreground">{t("fields.tcBlocks")}</dt><dd>{s.tcBlocks ? t("yes") : t("no")}</dd>
              {classes.filter((c) => String(c.id) in s.classLimits).map((c) => (
                <div key={c.id} className="contents"><dt className="text-muted-foreground">{t("classLimit", { cls: name(c) })}</dt><dd>{format.number(s.classLimits[String(c.id)])}</dd></div>
              ))}
            </dl>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
