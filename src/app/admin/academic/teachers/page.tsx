// /admin/academic/teachers?class=..&session=.. — class teacher and subject teachers, per section (US-2.5).
import { Suspense } from "react";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { AlertTriangle, FileUp } from "lucide-react";
import { cn } from "cn";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { getSchoolDb } from "@/lib/tenant";
import { requirePermission } from "@/server/auth/dal";
import { listClasses } from "@/server/academic/classes";
import { copyTeachersAction, saveSectionTeachersAction } from "@/server/academic/teacher-actions";
import { sessionsForClass, teacherBoard } from "@/server/academic/teachers";
import { RowActionButton } from "../_components/row-action-button";
import { SectionTeachersForm } from "./section-teachers-form";

type SearchParams = Promise<{ class?: string | string[]; session?: string | string[] }>;

const selectClass = "h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";

export default async function TeachersPage({ searchParams }: { searchParams: SearchParams }) {
  const t = await getTranslations("teachersPage");
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">{t("title")}</h1>
          <p className="text-sm text-muted-foreground">{t("hint")}</p>
        </div>
        <Link href="/admin/academic/teachers/import" className={buttonVariants({ variant: "outline", size: "sm" })} id="teachers-import">
          <FileUp className="size-4" />
          {t("importCsv")}
        </Link>
      </div>
      <Suspense fallback={<Skeleton className="h-96 w-full max-w-6xl" />}>
        <Teachers searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Teachers({ searchParams }: { searchParams: SearchParams }) {
  await requirePermission("academic.manage");
  const { sdb } = await getSchoolDb();
  const t = await getTranslations("teachersPage");
  const ts = await getTranslations("sectionsPage");
  const bn = (await getLocale()) === "bn";
  const name = (x: { nameBn: string | null; nameEn: string }) => (bn ? (x.nameBn ?? x.nameEn) : x.nameEn);
  const sp = await searchParams;

  const classes = (await listClasses(sdb)).filter((c) => c.isActive);
  const cls = classes.find((c) => c.id === Number(sp.class)) ?? classes[0];
  if (!cls) return <p className="text-muted-foreground">{t("noClasses")}</p>;

  const { sessions, session, previous } = await sessionsForClass(sdb, cls.level, Number(sp.session));
  const classNav = (
    <nav aria-label={t("pickClass")} className="flex flex-wrap gap-1">
      {classes.map((c) => (
        <Link
          key={c.id}
          href={`/admin/academic/teachers?class=${c.id}`}
          aria-current={c.id === cls.id ? "page" : undefined}
          className={cn(buttonVariants({ variant: c.id === cls.id ? "secondary" : "ghost", size: "sm" }))}
        >
          {name(c)}
        </Link>
      ))}
    </nav>
  );
  if (!session) {
    return (
      <div className="max-w-6xl space-y-4">
        {classNav}
        <p id="no-session" className="rounded-md border p-6 text-center text-sm text-muted-foreground">
          {t(cls.level === "HIGHER_SECONDARY" ? "noCollegeSession" : "noSession")}
        </p>
      </div>
    );
  }

  const board = await teacherBoard(sdb, cls, session.id);
  const staffById = new Map(board.staff.map((s) => [s.id, s]));
  const options = board.staff.map((s) => ({ id: s.id, label: `${name(s)} — ${s.designation}`, isActive: s.isActive }));
  const filled = board.sections.some((s) => s.classTeacherId !== null || s.subjects.some((x) => x.staffId !== null));

  /** Why a saved choice won't work yet: no login, or no teacher role. */
  const problem = (staffId: number | null, asClassTeacher: boolean) => {
    const s = staffId === null ? null : staffById.get(staffId);
    if (!s) return null;
    if (!s.isActive) return t("warn.inactive", { name: name(s) });
    if (!s.hasLogin) return t("warn.noLogin", { name: name(s) });
    if (asClassTeacher ? !s.classTeacherRole : !s.teaches) return t(asClassTeacher ? "warn.noClassTeacherRole" : "warn.noTeacherRole", { name: name(s) });
    return null;
  };

  return (
    <div className="max-w-6xl space-y-4">
      {classNav}

      <div className="flex flex-wrap items-center gap-3">
        <form action="/admin/academic/teachers" className="flex items-center gap-2">
          <input type="hidden" name="class" value={cls.id} />
          <label htmlFor="t-session" className="text-sm text-muted-foreground">
            {t("session")}
          </label>
          <select key={session.id} id="t-session" name="session" defaultValue={session.id} className={selectClass}>
            {sessions.map((s) => (
              <option key={s.id} value={s.id}>
                {s.isCurrent ? `${s.name} (${t("current")})` : s.name}
              </option>
            ))}
          </select>
          <Button type="submit" size="sm" variant="outline" className="h-8">
            {t("show")}
          </Button>
        </form>
        {previous && (
          <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground" id="copy-teachers">
            {!filled && <span>{t("copyHint", { from: previous.name })}</span>}
            <RowActionButton
              action={copyTeachersAction}
              fields={{ classId: cls.id, fromSessionId: previous.id, toSessionId: session.id }}
              label={t("copy", { from: previous.name })}
              variant="outline"
            />
          </div>
        )}
      </div>

      {board.sections.length === 0 ? (
        <p id="no-sections" className="rounded-md border p-6 text-center text-sm text-muted-foreground">
          {t("noSections", { name: name(cls) })}
        </p>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {board.sections.map((sec) => {
            const others = sec.classTeacherId === null ? [] : board.classTeachers.filter((c) => c.staffId === sec.classTeacherId && c.sectionId !== sec.id);
            const warnings = [
              problem(sec.classTeacherId, true),
              others.length ? t("warn.twoSections", { list: others.map((o) => `${name(o.class)} ${o.section}`).join(", ") }) : null,
              ...[...new Set(sec.subjects.map((s) => s.staffId))].map((id) => problem(id, false)),
            ].filter((w): w is string => !!w);
            const unassigned = sec.subjects.filter((s) => s.staffId === null).length;
            return (
              <Card key={sec.id} data-section={sec.id}>
                <CardHeader>
                  <CardTitle className="flex flex-wrap items-center gap-2 text-base">
                    {name(cls)} — {sec.name}
                    {sec.group && <Badge variant="secondary">{name(sec.group)}</Badge>}
                    <Badge variant="outline">{ts(`shifts.${sec.shift}`)}</Badge>
                    <Badge variant="outline">{ts(`versions.${sec.version}`)}</Badge>
                    {sec.subjects.length > 0 && unassigned > 0 && (
                      <span className="text-xs font-normal text-muted-foreground">{t("unassigned", { n: unassigned })}</span>
                    )}
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  {warnings.length > 0 && (
                    <ul className="space-y-1 rounded-md border border-amber-500/40 bg-amber-50 p-2 text-xs text-amber-900 dark:bg-amber-950 dark:text-amber-100" data-warnings>
                      {warnings.map((w) => (
                        <li key={w} className="flex gap-1.5">
                          <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
                          {w}
                        </li>
                      ))}
                    </ul>
                  )}
                  <SectionTeachersForm
                    key={session.id}
                    action={saveSectionTeachersAction.bind(null, { sessionId: session.id, sectionId: sec.id })}
                    sectionId={sec.id}
                    staff={options}
                    classTeacherId={sec.classTeacherId}
                    subjects={sec.subjects.map((s) => ({ id: s.id, code: s.code, name: name(s), staffId: s.staffId }))}
                  />
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
      {board.staff.every((s) => !s.isActive) && (
        <p className="text-sm text-muted-foreground">
          {t("noStaff")}{" "}
          <Link href="/admin/staff/new" className="underline">
            {t("addStaff")}
          </Link>
        </p>
      )}
    </div>
  );
}
