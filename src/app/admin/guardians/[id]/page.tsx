// /admin/guardians/[id] — change a guardian's details (for all their children at once).
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { ArrowLeft } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { getSchoolDb } from "@/lib/tenant";
import { requirePermission } from "@/server/auth/dal";
import { updateGuardianAction } from "@/server/guardians/guardian-actions";
import { getGuardian } from "@/server/guardians/guardians";
import { GuardianForm } from "../_components/guardian-form";

type Params = Promise<{ id: string }>;

export default function GuardianPage({ params }: { params: Params }) {
  return (
    <div className="space-y-6">
      <Suspense fallback={<Skeleton className="h-96 w-full max-w-3xl" />}>
        <Guardian params={params} />
      </Suspense>
    </div>
  );
}

async function Guardian({ params }: { params: Params }) {
  await requirePermission("student.write");
  const { sdb } = await getSchoolDb();
  const id = Number((await params).id);
  const g = Number.isInteger(id) && id > 0 ? await getGuardian(sdb, id) : null; // through sdb: other schools' ids aren't found
  if (!g) notFound();
  const t = await getTranslations("guardiansPage");
  const ta = await getTranslations("admissionForm");
  const bn = (await getLocale()) === "bn";

  return (
    <div className="max-w-3xl space-y-4">
      <Link href="/admin/guardians" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" />
        {t("back")}
      </Link>
      <h1 id="guardian-name" className="text-2xl font-semibold">{g.name}</h1>
      <Card>
        <CardContent className="pt-6">
          <GuardianForm
            mode="edit"
            action={updateGuardianAction.bind(null, g.id)}
            initial={{ name: g.name, phone: g.phone, nid: g.nid ?? "", occupation: g.occupation ?? "" }}
          />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t("children")}</CardTitle>
        </CardHeader>
        <CardContent>
          <ul id="g-children" className="space-y-2 text-sm">
            {g.students.map((s) => (
              <li key={s.student.id} className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-muted-foreground">{s.student.studentCode}</span>
                <Link href={`/admin/students/${s.student.id}?tab=guardians`} className="hover:underline">{bn ? s.student.nameBn : s.student.nameEn}</Link>
                <span className="text-muted-foreground">· {s.relation === "OTHER" && s.relationLabel ? s.relationLabel : ta(`relations.${s.relation}`)}</span>
                {s.isPrimary && <Badge>{t("primary")}</Badge>}
                {s.student.status !== "ACTIVE" && <Badge variant="outline">{t(`statuses.${s.student.status}`)}</Badge>}
              </li>
            ))}
            {g.students.length === 0 && <li className="text-muted-foreground">{t("noChildren")}</li>}
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}
