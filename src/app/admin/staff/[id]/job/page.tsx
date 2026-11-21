// /admin/staff/[id]/job — employment, first joining, retirement; for teachers the main subject,
// MPO and NTRCA (T11.2).
import { Suspense } from "react";
import { getLocale, getTranslations } from "next-intl/server";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { subjectChoices } from "@/server/staff/profile";
import { saveJobAction } from "@/server/staff/profile-actions";
import { JobForm } from "../../_components/profile-forms";
import { loadProfile, ProfileHead } from "../_components/profile-page";

type Params = Promise<{ id: string }>;

export default function JobPage({ params }: { params: Params }) {
  return (
    <div className="max-w-4xl space-y-4">
      <Suspense fallback={<Skeleton className="h-[30rem] w-full" />}>
        <Job params={params} />
      </Suspense>
    </div>
  );
}

async function Job({ params }: { params: Params }) {
  const { p, sdb } = await loadProfile(params);
  const t = await getTranslations("staffProfile");
  const bn = (await getLocale()) === "bn";
  const teacher = p.category === "TEACHER";
  const subjects = teacher ? (await subjectChoices(sdb)).map((x) => ({ id: x.id, label: `${x.code} · ${bn ? x.nameBn : x.nameEn}` })) : [];
  const s = (x: string | number | null | undefined) => (x === null || x === undefined ? "" : String(x));
  return (
    <>
      <ProfileHead p={p} />
      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t("jobTitle")}</CardTitle>
          <CardDescription>{t("jobHint")}</CardDescription>
        </CardHeader>
        <CardContent>
          <JobForm
            action={saveJobAction.bind(null, p.id)}
            teacher={teacher}
            subjects={subjects}
            initial={{
              employmentType: s(p.employmentType), firstJoiningDate: s(p.firstJoiningDate), retirementDate: s(p.retirementDate), mainSubjectId: s(p.mainSubjectId),
              mpo: p.mpo ? "on" : "", mpoDate: s(p.mpoDate), ntrcaRegNo: s(p.ntrcaRegNo), ntrcaYear: s(p.ntrcaYear), ntrcaSubject: s(p.ntrcaSubject),
            }}
          />
        </CardContent>
      </Card>
    </>
  );
}
