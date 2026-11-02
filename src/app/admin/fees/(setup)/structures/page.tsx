// /admin/fees/structures?session=3 — how much each class pays for each fee type, per session (US-6.2).
import { Suspense } from "react";
import { getLocale, getTranslations } from "next-intl/server";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { getSchoolDb } from "@/lib/tenant";
import { requirePermission } from "@/server/auth/dal";
import { copyStructuresAction, saveStructuresAction } from "@/server/fees/fee-setup-actions";
import { previousSession, structureGrid } from "@/server/fees/structures";
import { RowActionButton } from "../../../academic/_components/row-action-button";
import { StructureGrid } from "./structure-grid";

type SearchParams = Promise<{ session?: string | string[] }>;

const selectClass = "h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";

export default async function FeeStructuresPage({ searchParams }: { searchParams: SearchParams }) {
  const t = await getTranslations("feeStructures");
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("hint")}</p>
      </div>
      <Suspense fallback={<Skeleton className="h-96 w-full max-w-6xl" />}>
        <Structures searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Structures({ searchParams }: { searchParams: SearchParams }) {
  await requirePermission("fee.setup");
  const { sdb } = await getSchoolDb();
  const t = await getTranslations("feeStructures");
  const bn = (await getLocale()) === "bn";
  const sessions = await sdb.academicSession.findMany({ orderBy: [{ type: "asc" }, { startDate: "desc" }], select: { id: true, name: true, type: true, isCurrent: true } });
  if (sessions.length === 0) return <p className="rounded-md border p-6 text-center text-sm text-muted-foreground">{t("noSessions")}</p>;
  const wanted = Number((await searchParams).session);
  const chosen = sessions.find((s) => s.id === wanted) ?? sessions.find((s) => s.isCurrent) ?? sessions[0];
  const grid = (await structureGrid(sdb, chosen.id))!;
  const prev = await previousSession(sdb, grid.session);
  const name = (x: { nameBn: string; nameEn: string }) => (bn ? x.nameBn : x.nameEn);
  const empty = Object.keys(grid.amounts).length === 0;

  return (
    <div className="max-w-6xl space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <form action="/admin/fees/structures" className="flex items-center gap-2">
          <label htmlFor="fs-session" className="text-sm text-muted-foreground">
            {t("session")}
          </label>
          <select key={chosen.id} id="fs-session" name="session" defaultValue={chosen.id} className={selectClass}>
            {sessions.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
                {s.type === "COLLEGE" ? ` (${t("college")})` : ""}
                {s.isCurrent ? ` — ${t("current")}` : ""}
              </option>
            ))}
          </select>
          <Button type="submit" size="sm" variant="outline" className="h-8">
            {t("show")}
          </Button>
        </form>
        {prev && prev._count.feeStructures > 0 && (
          <div id="copy-structures" className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            {empty && <span>{t("copyHint")}</span>}
            <RowActionButton action={copyStructuresAction} fields={{ fromSessionId: prev.id, toSessionId: grid.session.id }} label={t("copy", { from: prev.name })} variant="outline" />
          </div>
        )}
      </div>
      {grid.feeTypes.length === 0 || grid.classes.length === 0 ? (
        <p className="rounded-md border p-6 text-center text-sm text-muted-foreground">{t(grid.feeTypes.length === 0 ? "noFeeTypes" : "noClasses")}</p>
      ) : (
        <StructureGrid
          key={grid.session.id}
          action={saveStructuresAction.bind(null, grid.session.id)}
          classes={grid.classes.map((c) => ({ id: c.id, name: name(c), hasGroups: c.hasGroups }))}
          groups={grid.groups.map((g) => ({ id: g.id, name: name(g) }))}
          feeTypes={grid.feeTypes.map((f) => ({ id: f.id, name: name(f), frequency: f.frequency }))}
          amounts={grid.amounts}
        />
      )}
    </div>
  );
}
