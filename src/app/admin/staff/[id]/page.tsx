// /admin/staff/[id] — the person (details, photo), their login and roles, and switching them off;
// T11.2: the profile's tabs, and a summary (age, service, retirement, main subject, MPO).
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { ArrowLeft, CheckCircle2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { getSchoolDb } from "@/lib/tenant";
import { requirePermission } from "@/server/auth/dal";
import { can } from "@/server/auth/permissions";
import { createStaffLoginAction, deleteStaffAction, setStaffActiveAction, setStaffRolesAction, updateStaffAction } from "@/server/staff/staff-actions";
import { staffRecords } from "@/server/staff/staff-delete";
import { DeleteStaff } from "./_components/delete-staff";
import { getStaff } from "@/server/staff/staff";
import { getProfile, profileSummary } from "@/server/staff/profile";
import { toDhakaYmd } from "@/lib/dates";
import { ProfileTabs } from "./_components/profile-tabs";
import { PdsLink } from "./_components/profile-page";
import { teachingOf } from "@/server/academic/teachers";
import { signedFileUrl } from "@/server/storage/signed-url";
import { RowActionButton } from "../../academic/_components/row-action-button";
import { StudentPhoto } from "../../students/_components/student-photo";
import { LoginCard } from "../_components/login-card";
import { StaffForm } from "../_components/staff-form";

type Params = Promise<{ id: string }>;
type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default function StaffMemberPage({ params, searchParams }: { params: Params; searchParams: SearchParams }) {
  return (
    <div className="space-y-6">
      <Suspense fallback={<Skeleton className="h-[36rem] w-full max-w-4xl" />}>
        <StaffMember params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function StaffMember({ params, searchParams }: { params: Params; searchParams: SearchParams }) {
  const me = await requirePermission("staff.manage");
  await connection(); // photo address depends on the current time
  const { sdb } = await getSchoolDb();
  const id = Number((await params).id);
  const s = Number.isInteger(id) && id > 0 ? await getStaff(sdb, id) : null; // through sdb: other schools' ids aren't found
  if (!s) notFound();
  const t = await getTranslations("staffPage");
  const tl = await getTranslations("staffLogin");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  const name = bn ? (s.nameBn ?? s.nameEn) : s.nameEn;
  const created = (await searchParams).created === "1";
  const isMe = s.userId === me.id;
  const teaching = await teachingOf(sdb, s.id);
  const records = await staffRecords(sdb, s.id); // T2.20: what keeps them from being deleted
  const profile = (await getProfile(sdb, s.id))!;
  const sum = profileSummary(profile, toDhakaYmd(new Date()));
  const tp = await getTranslations("staffProfile");
  const span = (x: { years: number; months: number; days: number } | null) => (x ? tp("span", { y: x.years, m: x.months }) : "—");
  const ymd = (d: string | null) => (d ? format.dateTime(new Date(`${d}T00:00:00Z`), { dateStyle: "long", timeZone: "UTC" }) : "—");
  const showTeaching = teaching.classTeacher.length + teaching.subjects.length > 0 || s.roles.some((r) => r === "TEACHER" || r === "CLASS_TEACHER");
  const label = (x: { nameBn: string; nameEn: string }) => (bn ? x.nameBn : x.nameEn);

  return (
    <div className="max-w-4xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link href="/admin/staff" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="size-4" />
          {t("back")}
        </Link>
        <div className="flex flex-wrap items-center gap-3">
        <PdsLink staffId={s.id} label={tp("pdsPdf")} />
        {can(me.roles, "leave.approve") && (
          <Link href={`/admin/leave/register/${s.id}`} id="leave-register-link" className="text-sm text-muted-foreground underline-offset-4 hover:underline">
            {t("leaveRegister")}
          </Link>
        )}
        </div>
      </div>
      {created && (
        <p id="created" role="status" className="flex items-center gap-2 rounded-md border border-emerald-600/40 bg-emerald-50 p-3 text-sm text-emerald-900 dark:bg-emerald-950 dark:text-emerald-100">
          <CheckCircle2 className="size-4" />
          {t("createdNote")}
        </p>
      )}

      <div className="flex flex-col gap-4 sm:flex-row">
        <StudentPhoto owner="staff" size="md" studentId={s.id} name={name} url={signedFileUrl(s.photoUrl)} />
        <div className="flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 id="staff-name" className="text-2xl font-semibold">{name}</h1>
            {!s.isActive && <Badge variant="outline">{t("inactive")}</Badge>}
            {isMe && <Badge variant="outline">{t("you")}</Badge>}
          </div>
          <p className="text-sm text-muted-foreground">{s.designation} · {s.phone}</p>
          {!isMe && (
            <div className="pt-2">
              {s.isActive ? (
                <RowActionButton key="off" action={setStaffActiveAction} fields={{ staffId: s.id, active: "0" }} label={t("deactivate")} confirmLabel={t("deactivateConfirm")} errors="staffErrors" variant="outline" />
              ) : (
                <RowActionButton key="on" action={setStaffActiveAction} fields={{ staffId: s.id, active: "1" }} label={t("activate")} errors="staffErrors" variant="outline" />
              )}
            </div>
          )}
        </div>
      </div>

      <ProfileTabs staffId={s.id} />

      <Card id="profile-summary">
        <CardHeader><CardTitle className="text-base">{tp("summaryTitle")}</CardTitle></CardHeader>
        <CardContent>
          <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-3">
            <div><dt className="text-muted-foreground">{tp("age")}</dt><dd>{sum.age === null ? "—" : tp("years", { n: sum.age })}</dd></div>
            <div><dt className="text-muted-foreground">{tp("service")}</dt><dd id="summary-service">{span(sum.service)}</dd></div>
            <div>
              <dt className="text-muted-foreground">{tp("retirement")}</dt>
              <dd id="summary-retirement">
                {ymd(sum.retirement)}
                {sum.retired ? <span className="text-destructive"> · {tp("retired")}</span> : sum.left && <span className="text-muted-foreground"> · {tp("left", { y: sum.left.years, m: sum.left.months })}</span>}
              </dd>
            </div>
            {profile.employmentType && <div><dt className="text-muted-foreground">{tp("f.employmentType")}</dt><dd>{tp(`employment.${profile.employmentType}`)}</dd></div>}
            {profile.category === "TEACHER" && (
              <>
                <div><dt className="text-muted-foreground">{tp("f.mainSubjectId")}</dt><dd>{profile.mainSubject ? label(profile.mainSubject) : "—"}</dd></div>
                <div><dt className="text-muted-foreground">{tp("f.mpo")}</dt><dd>{profile.mpo ? (profile.mpoDate ? tp("mpoSince", { date: ymd(profile.mpoDate) }) : tp("yes")) : tp("no")}</dd></div>
              </>
            )}
          </dl>
          {sum.age === null && <p className="mt-3 text-xs text-muted-foreground">{tp("fillPersonal")}</p>}
        </CardContent>
      </Card>

      <Card id="login" className="scroll-mt-20">
        <CardHeader>
          <CardTitle className="text-base">{tl("title")}</CardTitle>
          {s.user && (
            <CardDescription id="login-info">
              {tl("loginWith")}: <span className="font-mono">{[s.user.phone, s.user.email].filter(Boolean).join(" / ")}</span>
              {" · "}
              {s.user.lastLoginAt
                ? tl("lastLogin", { when: format.dateTime(s.user.lastLoginAt, { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Dhaka" }) })
                : tl("neverLoggedIn")}
              {!s.user.isActive && <> · <span className="text-destructive">{tl("off")}</span></>}
            </CardDescription>
          )}
        </CardHeader>
        <CardContent>
          <LoginCard
            hasLogin={!!s.user}
            roles={s.roles}
            canMake={s.isActive}
            createAction={createStaffLoginAction.bind(null, s.id)}
            rolesAction={setStaffRolesAction.bind(null, s.id)}
          />
        </CardContent>
      </Card>

      {showTeaching && (
        <Card id="teaching">
          <CardHeader>
            <CardTitle className="flex items-center justify-between gap-2 text-base">
              {t("teaching")}
              <Link href="/admin/academic/teachers" className="text-sm font-normal text-muted-foreground underline-offset-4 hover:underline">
                {t("teachingEdit")}
              </Link>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            {teaching.classTeacher.length === 0 && teaching.subjects.length === 0 ? (
              <p className="text-muted-foreground">{t("teachingNone")}</p>
            ) : (
              <>
                {teaching.classTeacher.length > 0 && (
                  <p>
                    <span className="text-muted-foreground">{t("classTeacherOf")}: </span>
                    {teaching.classTeacher.map((a) => `${label(a.section.class)} ${a.section.name}`).join(", ")}
                  </p>
                )}
                {teaching.subjects.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1">
                    <span className="text-muted-foreground">{t("subjectsOf")}:</span>
                    {teaching.subjects.map((a, i) => (
                      <Badge key={i} variant="outline">
                        {label(a.section.class)} {a.section.name} · {label(a.subject)}
                      </Badge>
                    ))}
                  </div>
                )}
              </>
            )}
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t("details")}</CardTitle>
        </CardHeader>
        <CardContent>
          <StaffForm
            action={updateStaffAction.bind(null, s.id)}
            submitLabel={t("save")}
            initial={{
              nameBn: s.nameBn ?? "", nameEn: s.nameEn, designation: s.designation, phone: s.phone, email: s.email ?? "",
              joiningDate: s.joiningDate ?? "", qualification: s.qualification ?? "", indexNo: s.indexNo ?? "", grade: s.grade ?? "",
            }}
          />
        </CardContent>
      </Card>

      {/* T2.20: added by mistake? */}
      <Card id="delete" className="border-destructive/30">
        <CardHeader>
          <CardTitle className="text-base">{t("deleteTitle")}</CardTitle>
        </CardHeader>
        <CardContent>
          <DeleteStaff action={deleteStaffAction.bind(null, s.id)} records={records} self={isMe} />
        </CardContent>
      </Card>
    </div>
  );
}
