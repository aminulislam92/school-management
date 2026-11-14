// /admin/students/subjects?class=3&section=12&group=1&q=রহিম — who sits which subject (this
// session): a row per student, a column per subject of the class (✓ main, "৪র্থ" the 4th;
// religion as one column), how many take each, and the students whose subjects don't add up (red).
// Filter by class (required), section, group, student; download as Excel or PDF; `&edit=1` fixes
// many students' group / electives / 4th at once (student.write).
// Teachers see only their own classes / sections, like the student list.
import { Suspense } from "react";
import Link from "next/link";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { ArrowLeft, FileSpreadsheet, FileText, Pencil } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "cn";
import { getSchoolDb } from "@/lib/tenant";
import { requirePermission } from "@/server/auth/dal";
import { can } from "@/server/auth/permissions";
import { saveSubjectsAction } from "@/server/students/subject-actions";
import { filterQuery, subjectFilterFor } from "@/server/students/subject-filter";
import { subjectTable, type SubjectProblem } from "@/server/students/subject-list";
import { FilterBar } from "./filter-bar";
import { SubjectEditor } from "./subject-editor";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default function SubjectListPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <div className="space-y-4">
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <SubjectList searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function SubjectList({ searchParams }: { searchParams: SearchParams }) {
  const user = await requirePermission("student.read");
  const { sdb } = await getSchoolDb();
  const t = await getTranslations("subjectList");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  const name = (x: { nameBn: string; nameEn: string }) => (bn ? x.nameBn : x.nameEn);

  const sp = await searchParams;
  const { viewingIds, classes, sections, groups, filter } = await subjectFilterFor(sdb, user, sp);
  const data = filter ? await subjectTable(sdb, filter, viewingIds) : null;
  const query = filter ? filterQuery(filter) : "";
  const canFix = can(user.roles, "student.write");
  const editing = canFix && sp.edit === "1" && !!data && data.electiveColumns.length > 0 && data.students.length > 0;
  const problemText = (p: SubjectProblem) => t(`problems.${p.code}`, { n: p.n ?? 0, subject: p.subject ?? "" });
  const rowBg = (bad: boolean) => (bad ? "bg-red-50 dark:bg-red-950" : "bg-background");

  return (
    <div className="space-y-4">
      <Link href="/admin/students" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" />{t("back")}</Link>
      <div>
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("hint")}</p>
      </div>

      {classes.length === 0 ? (
        <p className="rounded-md border p-6 text-center text-sm text-muted-foreground">{t("noSections")}</p>
      ) : (
        <FilterBar
          classes={classes}
          sections={sections.map((s) => ({ id: s.id, name: s.name, classId: s.classId, students: s.students }))}
          groups={groups}
          values={{ classId: filter?.classId ?? null, sectionId: filter?.sectionId ?? null, groupId: filter?.groupId ?? null, q: filter?.q ?? "" }}
        />
      )}

      {data && filter && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2 print:hidden">
            <p className="mr-auto text-sm">
              {t("summary", { n: data.students.length })}
              {data.withProblems > 0 && <span className="ml-2 font-medium text-destructive" id="problem-count">{t("withProblems", { n: data.withProblems })}</span>}
            </p>
            {canFix && data.electiveColumns.length > 0 && data.students.length > 0 && (
              <Link href={editing ? `/admin/students/subjects?${query}` : `/admin/students/subjects?${query}&edit=1`} className={buttonVariants({ variant: editing ? "secondary" : "outline", size: "sm" })} id="subjects-edit">
                <Pencil className="size-4" />{editing ? t("doneEditing") : t("edit")}
              </Link>
            )}
            {data.students.length > 0 && (
              <>
                <a href={`/api/students/subjects?${query}`} className={buttonVariants({ variant: "outline", size: "sm" })} id="subjects-excel"><FileSpreadsheet className="size-4" />{t("excel")}</a>
                <a href={`/api/pdf/subject-list?${query}`} target="_blank" rel="noopener" className={buttonVariants({ variant: "outline", size: "sm" })} id="subjects-pdf"><FileText className="size-4" />PDF</a>
              </>
            )}
          </div>

          {data.students.length === 0 ? (
            <p className="rounded-md border p-6 text-center text-sm text-muted-foreground" id="no-match">{t("noMatch")}</p>
          ) : editing ? (
            <SubjectEditor
              action={saveSubjectsAction.bind(null, filter.sectionId !== null ? { sectionId: filter.sectionId } : { classId: filter.classId })}
              columns={data.electiveColumns}
              groups={data.groups}
              rules={data.rules}
              showSection={data.manySections}
              students={data.students.map((s) => ({
                enrollmentId: s.enrollmentId, roll: s.roll, section: s.section, sectionGroupId: s.sectionGroupId, studentCode: s.studentCode,
                nameBn: s.nameBn, nameEn: s.nameEn, groupId: s.groupId, electiveKeys: s.electiveKeys, fourthKey: s.fourthKey,
              }))}
            />
          ) : data.columns.length === 0 ? (
            <p className="rounded-md border p-6 text-center text-sm text-muted-foreground">{t("noSubjects")} <Link href={`/admin/academic/class-subjects?class=${data.class.id}`} className="underline underline-offset-4">{t("setUp")}</Link></p>
          ) : (
            <div className="overflow-x-auto rounded-md border">
              <table className="w-full text-sm" id="subject-table">
                <thead className="bg-muted/50">
                  <tr className="align-bottom">
                    {data.manySections && <th className="px-2 py-2 text-left font-medium">{t("section")}</th>}
                    <th className="sticky left-0 bg-muted px-2 py-2 text-right font-medium">{t("roll")}</th>
                    <th className="sticky left-10 bg-muted px-2 py-2 text-left font-medium">{t("student")}</th>
                    {data.columns.map((c) => (
                      <th key={c.key} className={cn("px-1.5 py-2 text-center text-xs font-medium", c.type === "OPTIONAL" && "bg-sky-50 dark:bg-sky-950")} title={`${c.code} ${name(c)}`}>
                        <span className="block font-mono text-muted-foreground">{c.code}</span>
                        <span className="block max-w-20 leading-tight">{name(c)}</span>
                      </th>
                    ))}
                    {data.hasReligion && <th className="px-2 py-2 text-left text-xs font-medium">{t("religion")}</th>}
                    <th className="px-2 py-2 text-left text-xs font-medium">{t("problemsTitle")}</th>
                  </tr>
                </thead>
                <tbody>
                  {data.students.map((s) => (
                    <tr key={s.enrollmentId} className={cn("border-t", s.problems.length > 0 && "bg-red-50 dark:bg-red-950/40")} data-student={s.studentCode}>
                      {data.manySections && <td className="px-2 py-1.5">{s.section}</td>}
                      <td className={cn("sticky left-0 px-2 py-1.5 text-right tabular-nums", rowBg(s.problems.length > 0))}>{format.number(s.roll)}</td>
                      <td className={cn("sticky left-10 px-2 py-1.5", rowBg(s.problems.length > 0))}>
                        <Link href={`/admin/students/${s.id}`} className="underline-offset-4 hover:underline">{name(s)}</Link>
                        <span className="block text-xs text-muted-foreground">{s.studentCode}{s.group ? ` · ${name(s.group)}` : ""}</span>
                      </td>
                      {data.columns.map((c) => {
                        const cell = s.cells[c.key];
                        return (
                          <td key={c.key} className={cn("px-1.5 py-1.5 text-center", c.type === "OPTIONAL" && "bg-sky-50/60 dark:bg-sky-950/40")} data-cell={`${s.studentCode}:${c.code}`}>
                            {cell?.kind === "fourth" ? <Badge variant="outline" className="px-1 text-[11px]">{t("fourth")}</Badge> : cell ? "✓" : ""}
                          </td>
                        );
                      })}
                      {data.hasReligion && <td className="px-2 py-1.5 text-xs">{s.religion?.kind === "religion" ? name(s.religion) : "—"}</td>}
                      <td className="px-2 py-1.5 text-xs text-destructive">{s.problems.map(problemText).join(" · ")}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="border-t-2 bg-muted/30 text-xs">
                  <tr>
                    {data.manySections && <td />}
                    <td className="sticky left-0 bg-muted px-2 py-2" />
                    <td className="sticky left-10 bg-muted px-2 py-2 font-medium">{t("total")}</td>
                    {data.columns.map((c) => {
                      const n = data.totals[c.key];
                      return (
                        <td key={c.key} className="px-1.5 py-2 text-center tabular-nums" data-total={c.code}>
                          <span className="block font-semibold">{format.number(n.main + n.fourth)}</span>
                          {n.fourth > 0 && <span className="block text-muted-foreground">{t("fourthN", { n: n.fourth })}</span>}
                        </td>
                      );
                    })}
                    {data.hasReligion && <td className="px-2 py-2">{data.religions.map((r) => `${name(r)} ${format.number(r.n)}`).join(", ")}</td>}
                    <td />
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
          {!editing && data.students.length > 0 && <p className="text-xs text-muted-foreground">{t("legend")}</p>}
        </div>
      )}
    </div>
  );
}
