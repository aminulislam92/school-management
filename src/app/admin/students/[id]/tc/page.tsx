// /admin/students/[id]/tc — give a TC: the student becomes "left" (nothing is deleted).
// Unpaid fees are shown first; giving the TC anyway needs a tick (and is logged).
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { ArrowLeft, BookX, HandCoins, TriangleAlert } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { toDhakaYmd } from "@/lib/dates";
import { getSchoolDb } from "@/lib/tenant";
import { requirePermission } from "@/server/auth/dal";
import { can } from "@/server/auth/permissions";
import { studentDues } from "@/server/fees/student-fees";
import { tcLibraryCheck } from "@/server/library/leaving";
import { issueTcAction } from "@/server/students/leaving-actions";
import { getStudentProfile } from "@/server/students/profile";
import { TcForm } from "./tc-form";

type Params = Promise<{ id: string }>;

export default function TcPage({ params }: { params: Params }) {
  return (
    <div className="space-y-6">
      <Suspense fallback={<Skeleton className="h-80 w-full max-w-2xl" />}>
        <Tc params={params} />
      </Suspense>
    </div>
  );
}

async function Tc({ params }: { params: Params }) {
  const user = await requirePermission("student.write");
  await connection(); // "today" for the date box
  const { sdb } = await getSchoolDb();
  const id = Number((await params).id);
  const p = Number.isInteger(id) && id > 0 ? await getStudentProfile(sdb, id) : null; // through sdb: other schools' ids aren't found
  if (!p) notFound();
  const t = await getTranslations("tcPage");
  const bn = (await getLocale()) === "bn";
  const format = await getFormatter();
  const now = p.enrollments.find((e) => e.isCurrent) ?? p.enrollments[0];
  const dues = await studentDues(sdb, p.id);
  const owes = dues.due !== "0.00";
  const library = await tcLibraryCheck(sdb, p.id); // T16.6: books still out
  const money = (m: string) => `৳${format.number(Number(m), { maximumFractionDigits: 2 })}`;

  return (
    <div className="max-w-2xl space-y-4">
      <Link href={`/admin/students/${p.id}`} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" />
        {t("back")}
      </Link>
      <div>
        <h1 className="text-2xl font-semibold">{t("title", { name: bn ? p.nameBn : p.nameEn })}</h1>
        <p className="text-sm text-muted-foreground">
          <span className="font-mono">{p.studentCode}</span>
          {now && ` · ${bn ? now.class.nameBn : now.class.nameEn} · ${now.section} · ${t("roll")} ${format.number(now.roll)}`}
        </p>
      </div>
      {p.status !== "ACTIVE" ? (
        <p id="not-active" className="rounded-md border p-4 text-sm text-muted-foreground">{t("notActive")}</p>
      ) : (
        <Card>
          <CardContent className="space-y-4 pt-6">
            {owes && (
              <div id="tc-dues" role="alert" className="space-y-2 rounded-md border border-destructive/50 bg-destructive/5 p-3 text-sm">
                <p className="flex items-center gap-2 font-medium text-destructive">
                  <TriangleAlert className="size-4" />
                  {t("dues.title", { amount: money(dues.due) })}
                </p>
                <ul className="list-disc pl-5 text-muted-foreground">
                  {dues.months.slice(0, 12).map((m, i) => (
                    <li key={i}>
                      {m.title}: {money(m.due)}
                    </li>
                  ))}
                  {dues.months.length > 12 && <li>{t("dues.more", { n: dues.months.length - 12 })}</li>}
                </ul>
                {Number(dues.late) > 0 && <p className="text-muted-foreground">{t("dues.late", { amount: money(dues.late) })}</p>}
                {can(user.roles, "fee.collect") && dues.enrollmentId && (
                  <a href={`/admin/fees/collect?e=${dues.enrollmentId}`} className={buttonVariants({ size: "sm" })} id="tc-collect">
                    <HandCoins className="size-4" />
                    {t("dues.collect")}
                  </a>
                )}
              </div>
            )}
            {library.books.length > 0 && (
              <div id="tc-library" role="alert" className={`space-y-2 rounded-md border p-3 text-sm ${library.blocks ? "border-destructive/50 bg-destructive/5" : "border-amber-500/50 bg-amber-50 text-amber-900 dark:bg-amber-950 dark:text-amber-100"}`}>
                <p className="flex items-center gap-2 font-medium">
                  <BookX className="size-4" />
                  {t("library.title", { n: library.books.length })}
                </p>
                <ul className="list-disc pl-5">
                  {library.books.map((b) => (
                    <li key={b.accessionNo}>
                      <span className="font-mono">{b.accessionNo}</span> · {b.title} · {t("library.due", { date: format.dateTime(new Date(`${b.dueOn}T00:00:00Z`), { dateStyle: "medium", timeZone: "UTC" }) })}
                    </li>
                  ))}
                </ul>
                <p>{library.blocks ? t("library.blocks") : t("library.warn")}</p>
              </div>
            )}
            <div className="rounded-md border border-amber-500/50 bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-100">
              <p className="font-medium">{t("whatHappens")}</p>
              <ul className="mt-1 list-disc pl-5">
                <li>{t("effects.status")}</li>
                <li>{t("effects.seat")}</li>
                <li>{t("effects.login")}</li>
                <li>{t("effects.kept")}</li>
                <li>{t("effects.libraryCard")}</li>
                <li>{t("effects.transport")}</li>
              </ul>
            </div>
            <TcForm studentId={p.id} today={toDhakaYmd(new Date())} action={issueTcAction.bind(null, p.id)} dues={owes ? money(dues.due) : null} />
          </CardContent>
        </Card>
      )}
    </div>
  );
}
