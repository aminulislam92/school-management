// /admin/staff/[id]/certificate — a teacher's or staff member's experience certificate (অভিজ্ঞতা
// সনদ) or service certificate (চাকরির প্রত্যয়নপত্র), T13.6. The details come from their profile;
// the office picks the kind, the last working day of someone who left, what it is for and a word
// on their work. Their certificates are listed above with print links. staff.manage + the plan's
// certificates module; another school's staff is not found (sdb).
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { ArrowLeft, FileDown } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { getSchoolDb } from "@/lib/tenant";
import { requireFeature, requirePermission } from "@/server/auth/dal";
import { issueStaffCertificateAction } from "@/server/certificates/certificate-actions";
import { staffCertificateStart } from "@/server/certificates/staff-certificate";
import { StaffCertificateForm } from "./staff-certificate-form";

type Params = Promise<{ id: string }>;
type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default function StaffCertificatePage({ params, searchParams }: { params: Params; searchParams: SearchParams }) {
  return (
    <div className="space-y-6">
      <Suspense fallback={<Skeleton className="h-80 w-full max-w-2xl" />}>
        <StaffCertificate params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function StaffCertificate({ params, searchParams }: { params: Params; searchParams: SearchParams }) {
  await requirePermission("staff.manage");
  await requireFeature("certificates");
  const { sdb } = await getSchoolDb();
  const id = Number((await params).id);
  const start = Number.isInteger(id) && id > 0 ? await staffCertificateStart(sdb, id) : null;
  if (!start) notFound();
  const t = await getTranslations("staffCertificatePage");
  const tk = await getTranslations("certificates.kinds");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  const { staff: s, certificates } = start;
  const saved = (await searchParams).saved === "1";
  return (
    <div className="max-w-2xl space-y-4">
      <Link href={`/admin/staff/${s.id}`} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" />
        {t("back")}
      </Link>
      <div>
        <h1 className="text-2xl font-semibold">{t("title", { name: bn ? (s.nameBn ?? s.nameEn) : s.nameEn })}</h1>
        <p className="text-sm text-muted-foreground">
          {s.designation}
          {s.joiningDate ? ` · ${t("joined")} ${format.dateTime(s.joiningDate, { dateStyle: "medium", timeZone: "UTC" })}` : ""}
          {s.isActive ? "" : ` · ${t("inactive")}`}
        </p>
      </div>
      {saved && <p role="status" className="rounded-md border border-emerald-300 bg-emerald-50 px-3 py-2 text-sm text-emerald-900" id="certificate-saved">{t("saved")}</p>}
      {certificates.length > 0 && (
        <Card>
          <CardHeader><CardTitle className="text-base">{t("given")}</CardTitle></CardHeader>
          <CardContent>
            <ul className="space-y-1.5 text-sm" id="staff-certificates">
              {certificates.map((c) => (
                <li key={c.id} className="flex flex-wrap items-center gap-2">
                  <a href={`/api/pdf/certificate/${c.id}`} target="_blank" rel="noopener" className={`inline-flex items-center gap-1 font-mono hover:underline ${c.status === "CANCELLED" ? "line-through text-muted-foreground" : ""}`}>
                    <FileDown className="size-3.5" />{c.number}
                  </a>
                  <span>{tk(c.kind)}</span>
                  <span className="text-muted-foreground">{format.dateTime(c.issuedAt, { dateStyle: "medium", timeZone: "Asia/Dhaka" })}</span>
                  {c.status === "CANCELLED" && <span className="text-destructive">{t("cancelled")}</span>}
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}
      <Card>
        <CardContent className="pt-6">
          {s.joiningDate ? (
            <StaffCertificateForm staffId={s.id} active={s.isActive} action={issueStaffCertificateAction.bind(null, s.id)} />
          ) : (
            <p className="text-sm text-destructive" id="no-joining">{t("errors.noJoining")}</p>
          )}
        </CardContent>
      </Card>
      <p className="text-sm text-muted-foreground">{t("note")}</p>
    </div>
  );
}
