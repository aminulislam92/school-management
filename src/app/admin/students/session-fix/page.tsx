// /admin/students/session-fix?from=3&class=6&to=4 — T2.23: students admitted to the wrong session
// (2027's class 6 entered in 2026) moved to the right one: the same class, section and subjects,
// the enrollment itself moves (no false "not promoted" in the history). Rules and what blocks a
// student: src/server/students/session-correction.ts.
import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { getLocale, getTranslations } from "next-intl/server";
import { ArrowRight, CheckCircle2, Filter } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { getSchoolDb } from "@/lib/tenant";
import { sessionTypeOf } from "@/server/academic/teachers";
import { requirePermission } from "@/server/auth/dal";
import { sessionFixSetup } from "@/server/students/session-correction";
import { moveToSessionAction } from "@/server/students/session-fix-actions";
import { SessionFixForm } from "./session-fix-form";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
const selectClass = "h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";

export default async function SessionFixPage({ searchParams }: { searchParams: SearchParams }) {
  const t = await getTranslations("sessionFix");
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
        <p className="max-w-3xl text-sm text-muted-foreground">{t("hint")}</p>
      </div>
      <Suspense fallback={<Skeleton className="h-96 w-full max-w-5xl" />}>
        <SessionFix searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function SessionFix({ searchParams }: { searchParams: SearchParams }) {
  await requirePermission("student.write");
  await connection();
  const t = await getTranslations("sessionFix");
  const bn = (await getLocale()) === "bn";
  const name = (x: { nameBn: string; nameEn: string }) => (bn ? x.nameBn : x.nameEn);
  const { sdb } = await getSchoolDb();
  const [sessions, classes] = await Promise.all([
    sdb.academicSession.findMany({ orderBy: [{ startDate: "asc" }], select: { id: true, name: true, type: true, isCurrent: true, startDate: true } }),
    sdb.schoolClass.findMany({ where: { isActive: true }, orderBy: { order: "asc" }, select: { id: true, nameBn: true, nameEn: true, level: true } }),
  ]);
  const sp = await searchParams;
  const from = sessions.find((s) => s.id === Number(one(sp.from))) ?? sessions.find((s) => s.isCurrent) ?? sessions.at(-1);
  const others = from ? sessions.filter((s) => s.type === from.type && s.id !== from.id) : [];
  if (!from || others.length === 0) {
    return (
      <p className="max-w-3xl rounded-md border p-6 text-sm text-muted-foreground" id="session-fix-need">
        {t("needSession")} <Link href="/admin/academic/sessions" className="text-primary underline">{t("toSessions")}</Link>
      </p>
    );
  }
  const own = classes.filter((c) => sessionTypeOf(c.level) === from.type);
  // by default the first class that has someone studying in that session
  const filled = new Set((await sdb.enrollment.groupBy({ by: ["classId"], where: { sessionId: from.id, status: "ACTIVE" } })).map((g) => g.classId));
  const cls = own.find((c) => c.id === Number(one(sp.class))) ?? own.find((c) => filled.has(c.id)) ?? own[0];
  const to = others.find((s) => s.id === Number(one(sp.to))) ?? others.find((s) => s.startDate > from.startDate) ?? others[0];
  const setup = cls ? await sessionFixSetup(sdb, from.id, cls.id, to.id) : null;
  const doneParts = /^(\d+)-(\d+)-(\d+)$/.exec(one(sp.done));
  const done = doneParts ? { moved: Number(doneParts[1]), made: Number(doneParts[2]), oneTime: Number(doneParts[3]) } : null;

  return (
    <div className="max-w-5xl space-y-5">
      <form action="/admin/students/session-fix" className="flex flex-wrap items-end gap-3" id="session-fix-target">
        <div className="space-y-1">
          <label htmlFor="sf-from" className="block text-xs text-muted-foreground">{t("from")}</label>
          <select key={from.id} id="sf-from" name="from" defaultValue={from.id} className={selectClass}>
            {sessions.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </div>
        <div className="space-y-1">
          <label htmlFor="sf-class" className="block text-xs text-muted-foreground">{t("class")}</label>
          <select key={cls?.id ?? 0} id="sf-class" name="class" defaultValue={cls?.id} className={selectClass}>
            {own.map((c) => <option key={c.id} value={c.id}>{name(c)}</option>)}
          </select>
        </div>
        <ArrowRight className="mb-2 size-4 text-muted-foreground" />
        <div className="space-y-1">
          <label htmlFor="sf-to" className="block text-xs text-muted-foreground">{t("to")}</label>
          <select key={to.id} id="sf-to" name="to" defaultValue={to.id} className={selectClass}>
            {others.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </div>
        <Button type="submit" variant="outline">
          <Filter className="size-4" />
          {t("show")}
        </Button>
      </form>

      {done && (
        <div role="status" id="session-fix-done" className="space-y-1 rounded-md border border-emerald-500/50 p-4 text-sm text-emerald-700 dark:text-emerald-400">
          <p className="flex items-center gap-2"><CheckCircle2 className="size-4" />{t("done", { n: done.moved, session: to.name })}</p>
          {done.oneTime > 0 && <p className={done.made < done.oneTime ? "text-amber-700 dark:text-amber-400" : undefined}>{done.made < done.oneTime ? t("billsShort", { made: done.made, n: done.oneTime, session: to.name }) : t("billsMade", { n: done.made })}</p>}
        </div>
      )}

      {!setup?.ok ? (
        <p className="rounded-md border p-6 text-center text-sm text-muted-foreground">{t(`setupErrors.${setup?.error ?? "class"}`)}</p>
      ) : setup.setup.rows.length === 0 ? (
        <p className="rounded-md border p-6 text-center text-sm text-muted-foreground" id="session-fix-empty">{t("noStudents", { class: name(setup.setup.cls), session: from.name })}</p>
      ) : (
        <>
          <p className="text-sm" id="session-fix-path">
            {t("path", { class: name(setup.setup.cls), from: from.name, to: to.name })}
          </p>
          <SessionFixForm key={`${from.id}:${cls!.id}:${to.id}:${one(sp.done)}`} rows={setup.setup.rows} bn={bn} to={to.name} action={moveToSessionAction.bind(null, from.id, cls!.id, to.id)} />
        </>
      )}
    </div>
  );
}
