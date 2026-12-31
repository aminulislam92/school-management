import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { CalendarRange, BookOpen, ClipboardList, ChevronLeft, ChevronRight, FileSpreadsheet, GraduationCap, IdCard, KeyRound, UserPlus, UserRound } from "lucide-react";
import { ExportLinks } from "@/components/export-links";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { getSchoolDb } from "@/lib/tenant";
import { requirePermission } from "@/server/auth/dal";
import { can } from "@/server/auth/permissions";
import { signedFileUrl } from "@/server/storage/signed-url";
import { listFilterOptions, listSessions, listStudents, studentScope } from "@/server/students/list";
import { interpretSearch, isEmptyScope, listHref, PAGE_SIZE, parseStudentListParams } from "@/server/students/list-query";
import { StudentPhoto } from "./_components/student-photo";
import { PhotoZipButton } from "./_components/photo-zip-button";
import { photoCounts } from "@/server/students/photo-zip";
import { StudentFilters } from "./student-filters";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default function StudentsPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <div className="space-y-6">
      <Suspense fallback={<Skeleton className="h-96 w-full max-w-6xl" />}>
        <Students searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Students({ searchParams }: { searchParams: SearchParams }) {
  const user = await requirePermission("student.read");
  await connection(); // photo addresses depend on the current time
  const t = await getTranslations("studentsPage");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  const canWrite = can(user.roles, "student.write");

  const query = parseStudentListParams(await searchParams);
  const { sdb } = await getSchoolDb();
  const { sessions, viewingIds } = await listSessions(sdb, query.sessionId);
  // Teachers: only their own classes/sections. Checked here, next to the data, not just by hiding menus.
  const scope = await studentScope(sdb, user, viewingIds);
  const rawParams = await searchParams;
  const [options, list, photos] = await Promise.all([listFilterOptions(sdb, scope, viewingIds), listStudents(sdb, query, scope, viewingIds), photoCounts(sdb, user, rawParams)]);
  // A scanned ID card (its barcode types the student code + Enter): straight to that student.
  if (list.total === 1 && interpretSearch(query.q).kind === "code") redirect(`/admin/students/${list.rows[0].student.id}`);

  const header = (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h1 className="text-2xl font-semibold">{t("title")}</h1>
      <div className="flex flex-wrap gap-2">
        {can(user.roles, "user.manage") && (
          <Link href="/admin/students/logins" className={buttonVariants({ variant: "outline" })}>
            <KeyRound className="size-4" />
            {t("logins")}
          </Link>
        )}
        {can(user.roles, "student.promote") && (
          <Link href="/admin/students/promotion" className={buttonVariants({ variant: "outline" })} id="to-promotion">
            <GraduationCap className="size-4" />
            {t("promotion")}
          </Link>
        )}
        <Link href="/admin/students/subjects" className={buttonVariants({ variant: "outline" })} id="to-subjects">
          <BookOpen className="size-4" />
          {t("subjectList")}
        </Link>
        {can(user.roles, "certificate.print") && (
          <Link href="/admin/students/id-cards" className={buttonVariants({ variant: "outline" })}>
            <IdCard className="size-4" />
            {t("idCards")}
          </Link>
        )}
        {canWrite && (
          <Link href="/admin/students/session-fix" className={buttonVariants({ variant: "outline" })} id="to-session-fix">
            <CalendarRange className="size-4" />
            {t("sessionFix")}
          </Link>
        )}
        {canWrite && (
          <Link href="/admin/students/collect" className={buttonVariants({ variant: "outline" })} id="to-collect">
            <ClipboardList className="size-4" />
            {t("collect")}
          </Link>
        )}
        {canWrite && (
          <Link href="/admin/students/import" className={buttonVariants({ variant: "outline" })} id="to-import">
            <FileSpreadsheet className="size-4" />
            {t("import")}
          </Link>
        )}
        {canWrite && (
          <Link href="/admin/students/new" className={buttonVariants()}>
            <UserPlus className="size-4" />
            {t("admit")}
          </Link>
        )}
      </div>
    </div>
  );

  if (isEmptyScope(scope)) {
    return (
      <div className="max-w-6xl space-y-4">
        {header}
        <p id="no-assignment" className="rounded-md border bg-muted/30 p-4 text-sm text-muted-foreground">{t("noAssignment")}</p>
      </div>
    );
  }

  const className = (c: { nameBn: string; nameEn: string }) => (bn ? c.nameBn : c.nameEn);
  const filterOptions = {
    sessions: sessions.map((s) => ({ id: s.id, label: s.name })),
    classes: options.classes.map((c) => ({ id: c.id, label: className(c) })),
    sections: options.sections.map((s) => ({ id: s.id, classId: s.classId, label: s.name })),
    groups: options.groups.map((g) => ({ id: g.id, classIds: g.classIds, label: className(g) })),
  };
  const values = {
    sessionId: query.sessionId ? String(query.sessionId) : "",
    classId: query.classId ? String(query.classId) : "",
    sectionId: query.sectionId ? String(query.sectionId) : "",
    groupId: query.groupId ? String(query.groupId) : "",
    gender: query.gender ?? "",
    status: query.status,
    q: query.q,
  };
  const from = (list.page - 1) * PAGE_SIZE + 1;
  const to = from + list.rows.length - 1;
  const filtered = listHref(query, { page: 1 }) !== "/admin/students";

  return (
    <div className="max-w-6xl space-y-4">
      {header}
      {/* key: fresh boxes when the address changes (Back button, "clear"). */}
      <StudentFilters key={listHref(query, { page: 1 })} options={filterOptions} values={values} />

      {list.total === 0 ? (
        <p id="list-empty" className="rounded-md border p-6 text-center text-sm text-muted-foreground">
          {filtered ? t("noMatch") : t("empty")}
        </p>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p id="list-summary" className="text-sm text-muted-foreground">
              {t("summary", { total: list.total, from, to })}
              {/* ছাত্র / ছাত্রী of the whole filtered list, not just this page */}
              {!query.gender && (
                <span id="gender-split" className="block text-foreground sm:inline">
                  <span className="hidden sm:inline"> · </span>
                  {t("genderSplit", { male: list.genders.male, female: list.genders.female })}
                  {list.genders.other > 0 && ` · ${t("genderOther", { n: list.genders.other })}`}
                </span>
              )}
              {canWrite && <span className="hidden sm:inline"> · {t("photoHint")}</span>}
            </p>
            {/* The same filters, as a file. A plain link: the browser downloads it. */}
            <a
              id="export-excel"
              href={listHref(query, { page: 1 }).replace("/admin/students", "/api/export/students")}
              className={buttonVariants({ variant: "outline", size: "sm" })}
              title={t("excelHint")}
              download
            >
              <FileSpreadsheet className="size-4" />
              {t("excel")}
            </a>
            <ExportLinks report="students" query={listHref(query, { page: 1 }).split("?")[1] ?? ""} idPrefix="export" excel={false} />
            {/* T2.22: the photos of this list, for the board's registration */}
            <PhotoZipButton query={listHref(query, { page: 1 }).split("?")[1] ?? ""} counts={photos} />
          </div>
          <div className="overflow-x-auto rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-12"><span className="sr-only">{t("photo")}</span></TableHead>
                  <TableHead>{t("studentId")}</TableHead>
                  <TableHead>{t("name")}</TableHead>
                  <TableHead>{t("classSection")}</TableHead>
                  <TableHead className="text-right">{t("roll")}</TableHead>
                  <TableHead>{t("guardian")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {list.rows.map((e) => {
                  const s = e.student;
                  const name = bn ? s.nameBn : s.nameEn;
                  const g = s.guardians[0];
                  return (
                    <TableRow key={e.id} data-student={s.studentCode}>
                      <TableCell className="py-1.5">
                        {canWrite ? (
                          <StudentPhoto size="sm" studentId={s.id} name={name} url={signedFileUrl(s.photoUrl)} />
                        ) : (
                          <Thumb url={signedFileUrl(s.photoUrl)} name={name} />
                        )}
                      </TableCell>
                      <TableCell className="font-mono text-sm">{s.studentCode}</TableCell>
                      <TableCell>
                        <div className="font-medium">
                          <Link href={`/admin/students/${s.id}`} className="hover:underline">{name}</Link>
                          {s.status !== "ACTIVE" && (
                            <Badge variant="outline" className="ml-2">{t(`filters.statuses.${s.status === "LEFT" && s.leftKind === "DROPOUT" ? "DROPOUT" : s.status}`)}</Badge>
                          )}
                        </div>
                        <div className="text-xs text-muted-foreground">{bn ? s.nameEn : s.nameBn}</div>
                      </TableCell>
                      <TableCell className="text-sm">
                        {className(e.class)} · {e.section.name}
                        {e.group && <div className="text-xs text-muted-foreground">{bn ? e.group.nameBn : e.group.nameEn}</div>}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">{format.number(e.roll)}</TableCell>
                      <TableCell className="text-sm">
                        {g ? (
                          <>
                            <div>{g.guardian.name}</div>
                            <a href={`tel:${g.guardian.phone}`} className="text-xs text-muted-foreground tabular-nums hover:underline">
                              {g.guardian.phone}
                            </a>
                          </>
                        ) : (
                          "—"
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
          {list.pages > 1 && (
            <nav aria-label={t("pages")} className="flex items-center justify-between gap-2">
              <PageLink href={list.page > 1 ? listHref(query, { page: list.page - 1 }) : null} rel="prev">
                <ChevronLeft className="size-4" />
                {t("prev")}
              </PageLink>
              <span id="page-of" className="text-sm text-muted-foreground">{t("pageOf", { page: list.page, pages: list.pages })}</span>
              <PageLink href={list.page < list.pages ? listHref(query, { page: list.page + 1 }) : null} rel="next">
                {t("next")}
                <ChevronRight className="size-4" />
              </PageLink>
            </nav>
          )}
        </>
      )}
    </div>
  );
}

function PageLink({ href, rel, children }: { href: string | null; rel: "prev" | "next"; children: React.ReactNode }) {
  const cls = buttonVariants({ variant: "outline", size: "sm" });
  if (!href) return <span className={`${cls} pointer-events-none opacity-50`} aria-disabled>{children}</span>;
  return <Link href={href} rel={rel} className={cls}>{children}</Link>;
}

/** Read-only small photo (teachers). */
function Thumb({ url, name }: { url: string | null; name: string }) {
  return (
    <div className="flex h-12 w-9 items-center justify-center overflow-hidden rounded border bg-muted text-muted-foreground">
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element -- our own small, already-resized file
        <img src={url} alt={name} className="size-full object-cover" />
      ) : (
        <UserRound className="size-5" />
      )}
    </div>
  );
}
