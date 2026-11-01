// /admin/students/[id]/tc — give a TC: the student becomes "left" (nothing is deleted).
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { ArrowLeft } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { toDhakaYmd } from "@/lib/dates";
import { getSchoolDb } from "@/lib/tenant";
import { requirePermission } from "@/server/auth/dal";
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
  await requirePermission("student.write");
  await connection(); // "today" for the date box
  const { sdb } = await getSchoolDb();
  const id = Number((await params).id);
  const p = Number.isInteger(id) && id > 0 ? await getStudentProfile(sdb, id) : null; // through sdb: other schools' ids aren't found
  if (!p) notFound();
  const t = await getTranslations("tcPage");
  const bn = (await getLocale()) === "bn";
  const format = await getFormatter();
  const now = p.enrollments.find((e) => e.isCurrent) ?? p.enrollments[0];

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
            <div className="rounded-md border border-amber-500/50 bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-100">
              <p className="font-medium">{t("whatHappens")}</p>
              <ul className="mt-1 list-disc pl-5">
                <li>{t("effects.status")}</li>
                <li>{t("effects.seat")}</li>
                <li>{t("effects.login")}</li>
                <li>{t("effects.kept")}</li>
              </ul>
            </div>
            <TcForm studentId={p.id} today={toDhakaYmd(new Date())} action={issueTcAction.bind(null, p.id)} />
          </CardContent>
        </Card>
      )}
    </div>
  );
}
