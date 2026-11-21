// /admin/students/[id]/attestation — a studying certificate (প্রত্যয়নপত্র) or a character
// certificate (চারিত্রিক সনদ), T13.5: the details come from the record; the office picks the
// kind, what it is for and the conduct. Then it is in the register and printed from the profile.
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { ArrowLeft } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { getSchoolDb } from "@/lib/tenant";
import { requireFeature, requirePermission } from "@/server/auth/dal";
import { attestationStart } from "@/server/certificates/attestation";
import { issueAttestationAction } from "@/server/certificates/certificate-actions";
import { AttestationForm } from "./attestation-form";

type Params = Promise<{ id: string }>;
type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default function AttestationPage({ params, searchParams }: { params: Params; searchParams: SearchParams }) {
  return (
    <div className="space-y-6">
      <Suspense fallback={<Skeleton className="h-80 w-full max-w-2xl" />}>
        <Attestation params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Attestation({ params, searchParams }: { params: Params; searchParams: SearchParams }) {
  await requirePermission("certificate.print");
  await requireFeature("certificates");
  const { sdb } = await getSchoolDb();
  const id = Number((await params).id);
  const start = Number.isInteger(id) && id > 0 ? await attestationStart(sdb, id) : null; // through sdb: other schools' ids aren't found
  if (!start) notFound();
  const t = await getTranslations("attestationPage");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  const { student: s, enrollment: e } = start;
  const asked = (await searchParams).kind === "CHARACTER" ? "CHARACTER" : "STUDYING";
  const kind = start.studying ? asked : "CHARACTER"; // a studying certificate only while studying
  return (
    <div className="max-w-2xl space-y-4">
      <Link href={`/admin/students/${s.id}`} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" />
        {t("back")}
      </Link>
      <div>
        <h1 className="text-2xl font-semibold">{t("title", { name: bn ? s.nameBn : s.nameEn })}</h1>
        <p className="text-sm text-muted-foreground">
          <span className="font-mono">{s.studentCode}</span>
          {e && ` · ${bn ? e.class.nameBn : e.class.nameEn} · ${e.section.name} · ${t("roll")} ${format.number(e.roll)} · ${e.session.name}`}
        </p>
      </div>
      <Card>
        <CardContent className="pt-6">
          <AttestationForm studentId={s.id} studying={start.studying} initialKind={kind} action={issueAttestationAction.bind(null, s.id)} />
        </CardContent>
      </Card>
      <p className="text-sm text-muted-foreground">{t("note")}</p>
    </div>
  );
}
