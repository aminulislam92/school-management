// /admin/students/id-cards — pick a section, get its ID cards as a PDF (opens in a new tab).
// A plain GET form: no JavaScript needed.
import { Suspense } from "react";
import Link from "next/link";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { ArrowLeft, IdCard } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { getSchoolDb } from "@/lib/tenant";
import { requireFeature, requirePermission } from "@/server/auth/dal";
import { listSessions } from "@/server/students/list";

const selectClass =
  "h-9 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";

export default function IdCardsPage() {
  return (
    <div className="space-y-6">
      <Suspense fallback={<Skeleton className="h-64 w-full max-w-xl" />}>
        <IdCards />
      </Suspense>
    </div>
  );
}

async function IdCards() {
  await requirePermission("certificate.print");
  await requireFeature("certificates");
  const { sdb } = await getSchoolDb();
  const t = await getTranslations("idCardsPage");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";

  // Sections with studying students in the current session(s), and how many.
  const { viewingIds } = await listSessions(sdb);
  const counts = await sdb.enrollment.groupBy({
    by: ["sectionId"],
    where: { sessionId: { in: viewingIds }, status: "ACTIVE", student: { status: "ACTIVE" } },
    _count: { _all: true },
  });
  const sections = await sdb.section.findMany({
    where: { id: { in: counts.map((c) => c.sectionId) } },
    orderBy: [{ class: { order: "asc" } }, { name: "asc" }],
    select: { id: true, name: true, class: { select: { id: true, nameBn: true, nameEn: true } } },
  });
  const countOf = new Map(counts.map((c) => [c.sectionId, c._count._all]));
  const byClass = new Map<number, { name: string; sections: typeof sections }>();
  for (const s of sections) {
    const g = byClass.get(s.class.id) ?? { name: bn ? s.class.nameBn : s.class.nameEn, sections: [] };
    g.sections.push(s);
    byClass.set(s.class.id, g);
  }

  return (
    <div className="max-w-xl space-y-4">
      <Link href="/admin/students" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" />
        {t("back")}
      </Link>
      <div>
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("hint")}</p>
      </div>
      {sections.length === 0 ? (
        <p id="no-sections" className="rounded-md border p-6 text-center text-sm text-muted-foreground">{t("empty")}</p>
      ) : (
        <Card>
          <CardContent className="pt-6">
            <form action="/api/pdf/id-cards" target="_blank" className="space-y-4">
              <label className="block space-y-2 text-sm font-medium">
                {t("section")}
                <select id="sectionId" name="sectionId" className={selectClass} required>
                  {[...byClass.values()].map((g) => (
                    <optgroup key={g.name} label={g.name}>
                      {g.sections.map((s) => (
                        <option key={s.id} value={s.id}>
                          {g.name} · {s.name} ({t("count", { n: countOf.get(s.id) ?? 0 })})
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>
              </label>
              <label className="block space-y-2 text-sm font-medium">
                {t("layout")}
                <select id="layout" name="layout" defaultValue="sheet" className={selectClass}>
                  <option value="sheet">{t("layouts.sheet")}</option>
                  <option value="pvc">{t("layouts.pvc")}</option>
                </select>
              </label>
              <Button type="submit">
                <IdCard className="size-4" />
                {t("make")}
              </Button>
              <p className="text-xs text-muted-foreground">{t("printTip", { perPage: format.number(5) })}</p>
            </form>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
