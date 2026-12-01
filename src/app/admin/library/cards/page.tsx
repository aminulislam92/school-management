// /admin/library/cards — library cards for many at once (T16.3): a section, a class or all staff;
// give cards to those without, or renew everyone's (after promotion: to the new session's end).
// The fee when ticked. One member's card: from the lookup. library.manage.
import { Suspense } from "react";
import { getLocale, getTranslations } from "next-intl/server";
import { BulkCardForm } from "@/components/library/card-forms";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { getSchoolDb } from "@/lib/tenant";
import { requirePermission } from "@/server/auth/dal";
import { bulkCardAction } from "@/server/library/card-actions";
import { getLibrarySettings } from "@/server/library/settings";
import { toPaisa } from "@/server/services/fees";

export default function LibraryCardsPage() {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full max-w-3xl" />}>
      <Cards />
    </Suspense>
  );
}

async function Cards() {
  await requirePermission("library.manage");
  const t = await getTranslations("libraryCards");
  const bn = (await getLocale()) === "bn";
  const { sdb } = await getSchoolDb();
  const [classes, settings] = await Promise.all([
    sdb.schoolClass.findMany({ orderBy: { order: "asc" }, select: { id: true, nameBn: true, nameEn: true, sections: { orderBy: { name: "asc" }, select: { id: true, name: true } } } }),
    getLibrarySettings(sdb),
  ]);
  const name = (x: { nameBn: string | null; nameEn: string }) => (bn ? x.nameBn || x.nameEn : x.nameEn);
  const scopes = [
    ...classes.flatMap((c) => [
      { value: `class:${c.id}`, label: t("bulk.wholeClass", { cls: name(c) }), group: name(c) },
      ...c.sections.map((s) => ({ value: `section:${s.id}`, label: `${name(c)} — ${s.name}`, group: name(c) })),
    ]),
    { value: "staff", label: t("bulk.allStaff"), group: t("bulk.staffGroup") },
  ];
  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("hint")}</p>
      </div>
      <Card>
        <CardContent className="pt-6">
          <BulkCardForm action={bulkCardAction} scopes={scopes} feeOn={toPaisa(settings.cardFee) > 0} />
        </CardContent>
      </Card>
    </div>
  );
}
