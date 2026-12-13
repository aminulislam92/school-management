// The dashboard's class routine card: print a section's weekly routine, every section's, or (a
// teacher) one's own week — each a PDF in a new tab (/api/pdf/class-routine).
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { CalendarRange, Printer } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getSchoolDb } from "@/lib/tenant";
import { printChoices } from "@/server/academic/routine-print";

export async function RoutinePrintCard({ userId, canEdit }: { userId: number; canEdit: boolean }) {
  const t = await getTranslations("home.routinePrint");
  const bn = (await getLocale()) === "bn";
  const { sdb } = await getSchoolDb();
  const { sections, teaches } = await printChoices(sdb, userId);
  if (!sections.length && !canEdit) return null; // nothing to print, nothing this person can do about it

  return (
    <Card id="routine-print">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base"><CalendarRange className="size-4" />{t("title")}</CardTitle>
        <CardDescription>{sections.length ? t("hint") : t("none")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {sections.length > 0 && (
          <form action="/api/pdf/class-routine" target="_blank" className="flex flex-wrap items-center gap-2">
            <select name="section" aria-label={t("section")} className="h-9 rounded-md border bg-background px-2 text-sm" defaultValue={sections[0].id}>
              {sections.map((s) => <option key={s.id} value={s.id}>{bn ? s.class.nameBn : s.class.nameEn} · {s.name}</option>)}
            </select>
            <Button type="submit" size="sm"><Printer className="size-4" />{t("print")}</Button>
            <a href="/api/pdf/class-routine?all=1" target="_blank" rel="noopener" className={buttonVariants({ size: "sm", variant: "outline" })} id="routine-print-all">{t("all", { n: sections.length })}</a>
          </form>
        )}
        <div className="flex flex-wrap gap-2">
          {teaches && <a href="/api/pdf/class-routine?mine=1" target="_blank" rel="noopener" className={buttonVariants({ size: "sm", variant: "outline" })} id="routine-print-mine">{t("mine")}</a>}
          {canEdit && <Link href="/admin/academic/routine" className={buttonVariants({ size: "sm", variant: "ghost" })}>{t("edit")}</Link>}
        </div>
      </CardContent>
    </Card>
  );
}
