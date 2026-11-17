// /admin/results/scales — the school's grade scales (ADMIN, US-7.3): each with its bands, its
// level, whether it is the default for that level, and how many classes' result rules use it;
// and the school's rule for fractional marks (T4.20).
import { Suspense } from "react";
import Link from "next/link";
import { getFormatter, getTranslations } from "next-intl/server";
import { ArrowLeft, CheckCircle2, Pencil, Plus } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { getSchoolDb } from "@/lib/tenant";
import { requirePermission } from "@/server/auth/dal";
import { deleteScaleAction, saveMarksRoundingAction } from "@/server/results/scale-actions";
import { listScales, marksRounding } from "@/server/results/scales";
import { RowActionButton } from "../../academic/_components/row-action-button";
import { RoundingForm } from "./rounding-form";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default async function GradeScalesPage({ searchParams }: { searchParams: SearchParams }) {
  const t = await getTranslations("gradeScales");
  return (
    <div className="space-y-6">
      <Link href="/admin/results/config" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" />
        {t("back")}
      </Link>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">{t("title")}</h1>
          <p className="max-w-3xl text-sm text-muted-foreground">{t("hint")}</p>
        </div>
        <Link href="/admin/results/scales/new" className={buttonVariants()} id="scale-new">
          <Plus className="size-4" />
          {t("new")}
        </Link>
      </div>
      <Suspense fallback={<Skeleton className="h-80 w-full max-w-5xl" />}>
        <Scales searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Scales({ searchParams }: { searchParams: SearchParams }) {
  await requirePermission("result.process");
  const t = await getTranslations("gradeScales");
  const format = await getFormatter();
  const { sdb } = await getSchoolDb();
  const [scales, rounding] = await Promise.all([listScales(sdb), marksRounding(sdb)]);
  const saved = Number((await searchParams).saved);
  const savedName = scales.find((s) => s.id === saved)?.name;

  return (
    <div className="max-w-5xl space-y-4">
      {savedName && (
        <p role="status" id="scale-saved" className="flex items-center gap-1 text-sm text-emerald-700 dark:text-emerald-400">
          <CheckCircle2 className="size-4" />
          {t("saved", { name: savedName })}
        </p>
      )}
      <Card id="rounding">
        <CardHeader className="space-y-1">
          <CardTitle className="text-base">{t("roundingTitle")}</CardTitle>
          <p className="text-sm text-muted-foreground">{t("roundingHint")}</p>
        </CardHeader>
        <CardContent>
          <RoundingForm action={saveMarksRoundingAction} initial={rounding} />
        </CardContent>
      </Card>
      {scales.length === 0 ? (
        <p className="rounded-md border p-6 text-center text-sm text-muted-foreground">{t("none")}</p>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {scales.map((s) => (
            <Card key={s.id} data-scale={s.id}>
              <CardHeader className="space-y-2">
                <CardTitle className="flex flex-wrap items-center gap-2 text-base">
                  {s.name}
                  {s.isDefault && <Badge>{t("defaultBadge")}</Badge>}
                  {s.bands.length === 0 && <Badge variant="outline">{t("commentOnlyBadge")}</Badge>}
                </CardTitle>
                <p className="text-sm text-muted-foreground">
                  {s.level ? t(`levels.${s.level}`) : t("allLevels")} · {t("usedBy", { n: s.used })}
                </p>
              </CardHeader>
              <CardContent className="space-y-3">
                {s.bands.length === 0 ? (
                  <p className="text-sm text-muted-foreground">{t("commentOnlyHint")}</p>
                ) : (
                  <table className="w-full text-sm">
                    <thead className="text-left text-xs text-muted-foreground">
                      <tr>
                        <th className="py-1 font-medium">{t("letter")}</th>
                        <th className="py-1 font-medium">{t("range")}</th>
                        <th className="py-1 text-right font-medium">{t("point")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {s.bands.map((b) => (
                        <tr key={b.letter} className={b.isFail ? "text-destructive" : undefined}>
                          <td className="py-0.5 font-medium">{b.letter}</td>
                          <td className="py-0.5">{format.number(b.minPercent)}–{format.number(b.maxPercent)}</td>
                          <td className="py-0.5 text-right">{format.number(b.point, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
                <div className="flex flex-wrap items-center gap-2 border-t pt-3">
                  <Link href={`/admin/results/scales/${s.id}`} className={buttonVariants({ variant: "outline", size: "sm" })}>
                    <Pencil className="size-4" />
                    {t("edit")}
                  </Link>
                  {s.used === 0 && scales.length > 1 && (
                    <RowActionButton action={deleteScaleAction} fields={{ id: s.id }} label={t("delete")} confirmLabel={t("confirmDelete")} errors="gradeScaleErrors" />
                  )}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
