import { Suspense } from "react";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { Skeleton } from "@/components/ui/skeleton";
import { toDhakaYmd } from "@/lib/dates";
import { getSchoolDb } from "@/lib/tenant";
import { fileDataUri } from "@/server/storage/data-uri";
import { requirePermission } from "@/server/auth/dal";
import { admissionOptions, studentLimit } from "@/server/students/admission";
import { admitFormValues, applicationForAdmit } from "@/server/admission/selection";
import { AdmissionForm } from "./admission-form";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default async function NewStudentPage({ searchParams }: { searchParams: SearchParams }) {
  const t = await getTranslations("admissionForm");
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("hint")}</p>
      </div>
      <Suspense fallback={<Skeleton className="h-[48rem] w-full max-w-4xl" />}>
        <Admission searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Admission({ searchParams }: { searchParams: SearchParams }) {
  await requirePermission("student.write");
  await connection(); // today's date and the current plan
  const { sdb } = await getSchoolDb();
  const t = await getTranslations("admissionForm");
  const [options, limit] = await Promise.all([admissionOptions(sdb), studentLimit(sdb)]);
  const today = toDhakaYmd(new Date());

  // ?application=12: a child chosen online (T6.11), the form filled from the application
  const raw = (await searchParams).application;
  const appId = Number(Array.isArray(raw) ? raw[0] : raw);
  const app = raw ? (Number.isInteger(appId) && appId > 0 ? await applicationForAdmit(sdb, appId) : null) : undefined;
  const where = app === null && Number.isInteger(appId) && appId > 0 ? await sdb.admissionApplication.findUnique({ where: { id: appId }, select: { circularId: true, seatId: true } }) : null;
  // the application's photo, shown in the form (copied to the student when admitted)
  const appPhoto = app ? await fileDataUri((await sdb.admissionApplication.findUnique({ where: { id: app.id }, select: { photoKey: true } }))?.photoKey ?? null) : null;
  const section = app ? (options.sections.find((s) => s.classId === app.seat.classId && (app.groupId === null || s.groupId === app.groupId)) ?? null) : null;

  if (options.sections.length === 0) return <p className="text-muted-foreground">{t("setupFirst")}</p>;
  const full = limit.max !== null && limit.active >= limit.max;
  return (
    <div className="space-y-4">
      {limit.max !== null && (
        <p className={full ? "rounded-md bg-destructive/10 p-3 text-sm text-destructive" : "text-sm text-muted-foreground"}>
          {t(full ? "planFull" : "planUsage", { active: limit.active, max: limit.max, plan: limit.plan ?? "" })}
        </p>
      )}
      {!full && (
        <AdmissionForm
          options={options}
          today={today}
          initial={app ? admitFormValues(app, section?.id ?? null, today) : undefined}
          // gone (admitted, no longer chosen): the form says so — but stays mounted, so right after
          // admitting it (this page renders again, the application now admitted) "admitted" still shows
          application={app ? { id: app.id, appNo: app.appNo, photo: appPhoto, back: `/admin/admission/${app.circularId}/selection?class=${app.seatId}` } : app === null ? { id: 0, appNo: "", back: where ? `/admin/admission/${where.circularId}/selection?class=${where.seatId}` : "/admin/admission", gone: true } : undefined}
        />
      )}
    </div>
  );
}
