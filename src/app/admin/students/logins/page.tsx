// /admin/students/logins?section=12 — student logins for a whole section at once (US-1.3).
import { Suspense } from "react";
import Link from "next/link";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { ArrowLeft } from "lucide-react";
import { cn } from "cn";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { getSchoolDb } from "@/lib/tenant";
import { requirePermission } from "@/server/auth/dal";
import { createSectionLoginsAction } from "@/server/students/login-actions";
import { loginSections, schoolLoginUrl, sectionLogins } from "@/server/students/login";
import { CreateLogins } from "../_components/create-logins";

type SearchParams = Promise<{ section?: string | string[] }>;

export default function StudentLoginsPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <div className="space-y-6">
      <Suspense fallback={<Skeleton className="h-96 w-full max-w-5xl" />}>
        <StudentLogins searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function StudentLogins({ searchParams }: { searchParams: SearchParams }) {
  await requirePermission("user.manage");
  const t = await getTranslations("studentLogin");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  const { school, sdb } = await getSchoolDb();
  const { fromClass, sections } = await loginSections(sdb);
  const wanted = Number((await searchParams).section);
  const sec = sections.find((s) => s.id === wanted) ?? sections[0];
  const rows = sec ? await sectionLogins(sdb, sec.id) : [];
  const without = rows.filter((r) => !r.user && r.allowed).length;
  const label = (s: (typeof sections)[number]) => `${bn ? s.class.nameBn : s.class.nameEn} ${s.name}`;

  return (
    <div className="max-w-5xl space-y-4">
      <Link href="/admin/students" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" />
        {t("back")}
      </Link>
      <div>
        <h1 className="text-2xl font-semibold">{t("pageTitle")}</h1>
        <p className="text-sm text-muted-foreground">
          {fromClass ? t("pageHint", { from: bn ? fromClass.nameBn : fromClass.nameEn }) : t("why.studentLoginOff")}{" "}
          <Link href="/admin/settings/general" className="underline">
            {t("toSettings")}
          </Link>
        </p>
      </div>

      {!sec ? (
        fromClass && <p id="no-sections" className="rounded-md border p-6 text-center text-sm text-muted-foreground">{t("noSections")}</p>
      ) : (
        <>
          <nav aria-label={t("pickSection")} className="flex flex-wrap gap-1">
            {sections.map((s) => (
              <Link
                key={s.id}
                href={`/admin/students/logins?section=${s.id}`}
                aria-current={s.id === sec.id ? "page" : undefined}
                className={cn(buttonVariants({ variant: s.id === sec.id ? "secondary" : "ghost", size: "sm" }))}
              >
                {label(s)}
              </Link>
            ))}
          </nav>

          {rows.length === 0 ? (
            <p id="no-students" className="rounded-md border p-6 text-center text-sm text-muted-foreground">{t("noStudents")}</p>
          ) : (
            <>
              <div id="bulk">
                <CreateLogins
                  key={sec.id}
                  action={createSectionLoginsAction.bind(null, sec.id)}
                  label={t("createAll", { n: without })}
                  school={bn ? school.nameBn : school.nameEn}
                  loginUrl={await schoolLoginUrl()}
                  nothingToDo={without === 0 ? t("allHave") : undefined}
                />
              </div>
              <div className="overflow-x-auto rounded-md border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-14 text-right">{t("rollCol")}</TableHead>
                      <TableHead>{t("name")}</TableHead>
                      <TableHead>{t("studentId")}</TableHead>
                      <TableHead>{t("status")}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {rows.map((r) => (
                      <TableRow key={r.id} data-student={r.studentCode}>
                        <TableCell className="text-right tabular-nums">{format.number(r.roll)}</TableCell>
                        <TableCell>
                          <Link href={`/admin/students/${r.id}`} className="font-medium hover:underline">
                            {bn ? r.nameBn : r.nameEn}
                          </Link>
                        </TableCell>
                        <TableCell className="font-mono text-xs">{r.studentCode}</TableCell>
                        <TableCell className="text-xs">
                          {!r.user ? (
                            <Badge variant="outline">{t("none")}</Badge>
                          ) : !r.user.isActive ? (
                            <Badge variant="destructive">{t("off")}</Badge>
                          ) : (
                            <span className="flex flex-wrap items-center gap-1">
                              <Badge variant="secondary">{t("on")}</Badge>
                              {r.user.lastLoginAt
                                ? t("lastLogin", { when: format.dateTime(r.user.lastLoginAt, { dateStyle: "medium", timeZone: "Asia/Dhaka" }) })
                                : t("neverLoggedIn")}
                            </span>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}
