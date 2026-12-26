import { Fragment, Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { Bus, CalendarCheck, GraduationCap, UserRound, HardDrive, CalendarClock, CreditCard, FileText, Hourglass, IdCard, LibraryBig, Megaphone, MessageSquare, NotebookPen, UserX, Users, Wallet } from "lucide-react";
import { cn } from "cn";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { toDhakaYmd } from "@/lib/dates";
import { getSchoolDb } from "@/lib/tenant";
import { leftThisSession, longAbsentees } from "@/server/attendance/streaks";
import { moneyOverview, pendingAttendance, schoolOverview } from "@/server/dashboard";
import { waitingRequests } from "@/server/exams/marks-time";
import { leaveToday } from "@/server/staff/leave";
import { pendingChanges } from "@/server/staff/change-requests";
import { waitingCount } from "@/server/lessons/lesson-plans";
import { libraryCounts } from "@/server/library/loans";
import { papersDue } from "@/server/transport/papers";
import { storageUse } from "@/server/files/quota";
import { sizeParts } from "@/server/files/quota-rules";
import { deciderSections, pendingStudentLeave } from "@/server/attendance/student-leave";
import { requireUser } from "@/server/auth/dal";
import { noticesFor } from "@/server/notices/notices";
import { schoolFeatures } from "@/server/school/plan-access";
import { LOW_CREDITS } from "@/server/sms/usage";
import type { PlanFeature } from "@/server/super/plan-schema";
import { signedFileUrl } from "@/server/storage/signed-url";
import { can, STAFF_ROLES } from "@/server/auth/permissions";
import { staffHeadCount, studentHeadCount } from "@/server/students/head-count";
import { percent } from "@/server/students/head-count-rules";
import { RoutinePrintCard } from "./_components/routine-print-card";
import { GoogleCard } from "./_components/google-card";

/** The website-and-Google card (T19.6) needs "now" (once-a-day button). */
async function GoogleNow({ schoolId }: { schoolId: number }) {
  await connection();
  return <GoogleCard schoolId={schoolId} now={new Date()} />;
}

// School panel home (US-10.1), cards by what the user may see: the school's numbers and the
// subscription (admin, T5.18), money (report.finance), today's attendance still to take
// (attendance.take), the latest notices (T5.12), students absent many days in a row and who
// left this session (T5.8a), teachers' requests to enter marks after the deadline (T4.18),
// staff leave waiting for an answer and who is on leave today (admin, T8), students' leave
// applications waiting (class teacher: own sections; admin, T8.6).
export default function AdminHomePage() {
  return (
    <Suspense fallback={<Skeleton className="h-24 w-full max-w-2xl" />}>
      <Welcome />
    </Suspense>
  );
}

async function Welcome() {
  const user = await requireUser([...STAFF_ROLES]);
  const t = await getTranslations();
  const locale = await getLocale();
  const name = (locale === "bn" && user.nameBn) || user.nameEn;
  // only the modules in the school's plan (T6.6)
  const features = user.schoolId === null ? null : await schoolFeatures(user.schoolId);
  const on = (f: PlanFeature) => !features || features.has(f);

  return (
    <div className="max-w-3xl space-y-4">
      <div className="space-y-2">
        <h1 className="text-2xl font-semibold">{t("home.welcomeUser", { name })}</h1>
        <div className="flex flex-wrap gap-2">
          {user.roles.map((role) => (
            <Badge key={role} variant="secondary">
              {t(`roles.${role}`)}
            </Badge>
          ))}
        </div>
      </div>
      {can(user.roles, "student.write") && (
        <Suspense fallback={<Skeleton className="h-28 w-full" />}>
          <HeadCount staff={can(user.roles, "staff.manage")} />
        </Suspense>
      )}
      {user.roles.includes("ADMIN") && (
        <Suspense fallback={<Skeleton className="h-28 w-full" />}>
          <Overview attendance={on("attendance")} sms={on("sms")} />
        </Suspense>
      )}
      {can(user.roles, "settings.manage") && (
        <Suspense fallback={null}>
          <StorageCard />
        </Suspense>
      )}
      {can(user.roles, "settings.manage") && user.schoolId !== null && (
        <Suspense fallback={null}>
          <GoogleNow schoolId={user.schoolId} />
        </Suspense>
      )}
      {can(user.roles, "exam.manage") && on("exams") && (
        <Suspense fallback={null}>
          <MarksRequests />
        </Suspense>
      )}
      {can(user.roles, "leave.approve") && on("attendance") && (
        <Suspense fallback={null}>
          <StaffLeave />
        </Suspense>
      )}
      {can(user.roles, "staff.manage") && (
        <Suspense fallback={null}>
          <ProfileChanges />
        </Suspense>
      )}
      {can(user.roles, "studentLeave.decide") && on("attendance") && (
        <Suspense fallback={null}>
          <StudentLeaveWaiting user={{ id: user.id, roles: user.roles }} />
        </Suspense>
      )}
      {can(user.roles, "library.manage") && on("library") && (
        <Suspense fallback={null}>
          <LibrarySummary />
        </Suspense>
      )}
      {can(user.roles, "transport.manage") && on("transport") && (
        <Suspense fallback={null}>
          <VehiclePapers />
        </Suspense>
      )}
      {can(user.roles, "lessonPlan.approve") && on("lessonplan") && (
        <Suspense fallback={null}>
          <LessonPlansWaiting />
        </Suspense>
      )}
      {can(user.roles, "report.finance") && on("fees") && (
        <Suspense fallback={<Skeleton className="h-24 w-full" />}>
          <Money />
        </Suspense>
      )}
      {can(user.roles, "attendance.take") && on("attendance") && (
        <Suspense fallback={<Skeleton className="h-20 w-full" />}>
          <Pending user={{ id: user.id, roles: user.roles }} />
        </Suspense>
      )}
      <Suspense fallback={<Skeleton className="h-24 w-full" />}>
        <LatestNotices />
      </Suspense>
      {on("routine") && can(user.roles, "student.read") && (
        <Suspense fallback={null}>
          <RoutinePrintCard userId={user.id} canEdit={can(user.roles, "academic.manage")} />
        </Suspense>
      )}
      {can(user.roles, "attendance.take") && on("attendance") && (
        <Suspense fallback={<Skeleton className="h-32 w-full" />}>
          <LongAbsent user={{ id: user.id, roles: user.roles }} />
        </Suspense>
      )}
      {can(user.roles, "student.write") && (
        <Suspense fallback={<Skeleton className="h-20 w-full" />}>
          <LeftCount />
        </Suspense>
      )}
    </div>
  );
}

const SHOW = 20;

/** Teachers' and staff's own profile changes waiting for the office (T11.5). None → no card. */
async function ProfileChanges() {
  const t = await getTranslations("staffChanges");
  const { sdb } = await getSchoolDb();
  const n = await pendingChanges(sdb);
  if (n === 0) return null;
  return (
    <Link id="profile-changes-card" href="/admin/staff/requests" className="flex items-center gap-2 rounded-lg border border-amber-300 p-4 text-sm hover:bg-muted/50 dark:border-amber-800">
      <IdCard className="size-4" />
      <span className="font-medium">{t("dashboard", { n })}</span>
    </Link>
  );
}

/** The library at a glance (T16.0): who may borrow; books out and late (T16.5) — late ones are waiting work. */
async function LibrarySummary() {
  await connection(); // "today": late books
  const t = await getTranslations("library");
  const { sdb } = await getSchoolDb();
  const [students, staff, loans] = await Promise.all([
    sdb.enrollment.count({ where: { status: "ACTIVE", session: { isCurrent: true }, student: { status: "ACTIVE" } } }),
    sdb.staff.count({ where: { isActive: true } }),
    libraryCounts(sdb, toDhakaYmd(new Date())),
  ]);
  return (
    <Link id="library-card" href="/admin/library/desk" className={`flex flex-wrap items-center gap-2 rounded-lg border p-4 text-sm hover:bg-muted/50 ${loans.late ? "border-amber-300 dark:border-amber-800" : ""}`}>
      <LibraryBig className="size-4" />
      <span className="font-medium">{t("dashboard", { students, staff })}</span>
      <span className="text-muted-foreground">{t("dashboardLoans", { out: loans.out, late: loans.late })}</span>
    </Link>
  );
}

/** The school's files against the plan's storage (T18.2): amber from 80%, red when full. */
async function StorageCard() {
  await connection(); // the running subscription ("now")
  const t = await getTranslations("storage");
  const format = await getFormatter();
  const { sdb } = await getSchoolDb();
  const u = await storageUse(sdb);
  const size = (bytes: number) => {
    const p = sizeParts(bytes);
    return `${format.number(p.n, { maximumFractionDigits: 1 })} ${p.unit}`;
  };
  const pct = Math.min(100, Math.round(u.share * 100));
  return (
    <Card id="storage-card" data-level={u.level} className={u.level === "full" ? "border-destructive/50" : u.level === "warn" ? "border-amber-300 dark:border-amber-800" : undefined}>
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-base"><HardDrive className="size-4" />{t("title")}</CardTitle>
        <CardDescription>
          {u.limitBytes === null ? t("usedNoLimit", { used: size(u.used) }) : t("used", { used: size(u.used), limit: size(u.limitBytes), pct })}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-2 text-sm">
        {u.limitBytes !== null && (
          <div className="h-2 w-full overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label={t("title")}>
            <div className={cn("h-full rounded-full", u.level === "full" ? "bg-destructive" : u.level === "warn" ? "bg-amber-500" : "bg-primary")} style={{ width: `${pct}%` }} />
          </div>
        )}
        {u.trash > 0 && <p className="text-muted-foreground">{t("trash", { size: size(u.trash) })}</p>}
        {u.level === "full" && <p className="font-medium text-destructive">{t("full")}</p>}
        {u.level === "warn" && <p className="text-amber-700 dark:text-amber-400">{t("warn")}</p>}
      </CardContent>
    </Card>
  );
}

/** Vehicles' papers ended or ending within 30 days (T17.5). None → no card. */
async function VehiclePapers() {
  await connection(); // "today"
  const t = await getTranslations("transport.papersCard");
  const tf = await getTranslations("transport.fields");
  const format = await getFormatter();
  const { sdb } = await getSchoolDb();
  const due = await papersDue(sdb, toDhakaYmd(new Date()));
  if (due.length === 0) return null;
  const expired = due.some((d) => d.state === "expired");
  return (
    <Card id="vehicle-papers-card" className={expired ? "border-destructive/50" : "border-amber-300 dark:border-amber-800"}>
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-base"><Bus className="size-4" />{t("title", { n: due.length })}</CardTitle>
      </CardHeader>
      <CardContent>
        <ul className="space-y-1 text-sm">
          {due.slice(0, 6).map((d) => (
            <li key={`${d.vehicleId}-${d.paper}`}>
              <Link href={`/admin/transport/vehicles/${d.vehicleId}`} className="hover:underline">
                <b>{d.number}</b> · {tf(d.paper)} · {d.state === "expired" ? t("ended", { date: format.dateTime(new Date(`${d.until}T00:00:00Z`), { dateStyle: "medium", timeZone: "UTC" }) }) : t("left", { n: d.days })}
              </Link>
            </li>
          ))}
        </ul>
        {due.length > 6 && <Link href="/admin/transport/vehicles" className="mt-1 inline-block text-xs text-muted-foreground underline">{t("more", { n: due.length - 6 })}</Link>}
      </CardContent>
    </Card>
  );
}

/** Class plans waiting for approval (T15.3). None → no card. */
async function LessonPlansWaiting() {
  const t = await getTranslations("dashboard");
  const { sdb } = await getSchoolDb();
  const n = await waitingCount(sdb);
  if (n === 0) return null;
  return (
    <Link id="lesson-plans-card" href="/admin/lesson-plans/review" className="flex items-center gap-2 rounded-lg border border-amber-300 p-4 text-sm hover:bg-muted/50 dark:border-amber-800">
      <NotebookPen className="size-4" />
      <span className="font-medium">{t("lessonPlansPending", { n })}</span>
    </Link>
  );
}

/** Students' leave applications waiting for this user's answer. None → no card. */
async function StudentLeaveWaiting({ user }: { user: Parameters<typeof deciderSections>[1] }) {
  const t = await getTranslations("dashboard");
  const { sdb } = await getSchoolDb();
  const n = await pendingStudentLeave(sdb, await deciderSections(sdb, user));
  if (n === 0) return null;
  return (
    <Link id="student-leave-card" href="/admin/student-leave" className="flex items-center gap-2 rounded-lg border border-amber-300 p-4 text-sm hover:bg-muted/50 dark:border-amber-800">
      <CalendarClock className="size-4" />
      <span className="font-medium">{t("studentLeavePending", { n })}</span>
    </Link>
  );
}

/** Leave requests waiting for the admin, and who is on approved leave today. Neither → no card. */
async function StaffLeave() {
  await connection(); // "today"
  const t = await getTranslations("dashboard");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  const { sdb } = await getSchoolDb();
  const { pending, onLeave } = await leaveToday(sdb, toDhakaYmd(new Date()));
  if (pending === 0 && onLeave.length === 0) return null;
  return (
    <Card id="leave-card" className={pending ? "border-amber-300 dark:border-amber-800" : undefined}>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <CalendarClock className="size-4" />
          {t("leaveTitle")}
        </CardTitle>
        {pending > 0 && (
          <CardDescription>
            <Link href="/admin/leave/requests" className="font-medium text-amber-700 underline dark:text-amber-400">
              {t("leavePending", { n: pending })}
            </Link>
          </CardDescription>
        )}
      </CardHeader>
      {onLeave.length > 0 && (
        <CardContent>
          <p className="mb-2 text-sm text-muted-foreground">{t("leaveToday", { n: onLeave.length })}</p>
          <ul className="divide-y rounded-md border text-sm">
            {onLeave.map((r) => (
              <li key={r.id} className="flex items-center justify-between gap-3 px-3 py-2">
                <span className="font-medium">{bn ? (r.staff.nameBn ?? r.staff.nameEn) : r.staff.nameEn}</span>
                <span className="text-muted-foreground">
                  {t("leaveUntil", { type: bn ? r.type.nameBn : r.type.nameEn, date: format.dateTime(new Date(`${r.to}T00:00:00Z`), { day: "numeric", month: "short", timeZone: "UTC" }) })}
                </span>
              </li>
            ))}
          </ul>
        </CardContent>
      )}
    </Card>
  );
}

/** Exams where teachers asked to enter marks after the deadline (admin). Nothing waiting → no card. */
async function MarksRequests() {
  const t = await getTranslations("dashboard");
  const { sdb } = await getSchoolDb();
  const rows = await waitingRequests(sdb);
  if (rows.length === 0) return null;
  return (
    <Card id="marks-requests-card" className="border-amber-300 dark:border-amber-800">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Hourglass className="size-4" />
          {t("marksRequestsTitle", { n: rows.reduce((a, r) => a + r.n, 0) })}
        </CardTitle>
        <CardDescription>{t("marksRequestsHint")}</CardDescription>
      </CardHeader>
      <CardContent>
        <ul className="divide-y rounded-md border text-sm">
          {rows.map((r) => (
            <li key={r.examId}>
              <Link href={`/admin/exams/${r.examId}#marks-time`} className="flex items-center justify-between gap-3 px-3 py-2 hover:bg-muted/50">
                <span className="font-medium">{r.exam}</span>
                <span className="text-muted-foreground">{t("marksRequestsN", { n: r.n })}</span>
              </Link>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}

async function LongAbsent({ user }: { user: Parameters<typeof longAbsentees>[1] }) {
  const t = await getTranslations("dashboard");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  const { sdb } = await getSchoolDb();
  await connection();
  const { limit, rows } = await longAbsentees(sdb, user, toDhakaYmd(new Date()));
  const since = (ymd: string) => format.dateTime(new Date(`${ymd}T00:00:00Z`), { day: "numeric", month: "short", timeZone: "UTC" });
  return (
    <Card id="long-absent">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <UserX className="size-4" />
          {t("longAbsentTitle", { days: limit })}
        </CardTitle>
        <CardDescription>{t("longAbsentHint")}</CardDescription>
      </CardHeader>
      <CardContent>
        {rows.length === 0 ? (
          <p className="text-sm text-muted-foreground" id="long-absent-none">{t("longAbsentNone")}</p>
        ) : (
          <ul className="divide-y rounded-md border text-sm">
            {rows.slice(0, SHOW).map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2" data-enrollment={r.id}>
                <Link href={`/admin/students/${r.student.id}`} className="font-medium underline-offset-4 hover:underline">{bn ? r.student.nameBn : r.student.nameEn}</Link>
                <span className="text-muted-foreground">{t("classLine", { cls: bn ? r.class.nameBn : r.class.nameEn, section: r.section.name, roll: r.roll })}</span>
                <span className="ml-auto font-medium text-destructive tabular-nums">{t("daysSince", { days: r.days, since: since(r.since) })}</span>
                {r.phone ? <a href={`tel:${r.phone}`} className="font-mono text-xs underline">{r.phone}</a> : <span className="text-xs text-muted-foreground">{t("noPhone")}</span>}
              </li>
            ))}
            {rows.length > SHOW && <li className="px-3 py-2 text-muted-foreground">{t("andMore", { n: rows.length - SHOW })}</li>}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

async function LeftCount() {
  const t = await getTranslations("dashboard");
  const { sdb } = await getSchoolDb();
  const n = await leftThisSession(sdb);
  return (
    <Card id="left-count">
      <CardHeader>
        <CardTitle className="text-base">{t("leftTitle")}</CardTitle>
        <CardDescription>
          {t("leftLine", { tc: n.TC, dropout: n.DROPOUT, other: n.OTHER })}{" "}
          <Link href="/admin/students?status=LEFT" className="underline">{t("leftList")}</Link>
        </CardDescription>
      </CardHeader>
    </Card>
  );
}

/** Published notices for everyone or for staff, newest first (T5.12). */
async function LatestNotices() {
  const t = await getTranslations("dashboard");
  const format = await getFormatter();
  const { sdb } = await getSchoolDb();
  await connection(); // signed PDF links use the current time
  const rows = await noticesFor(sdb, { kind: "staff" }, 5);
  if (rows.length === 0) return null;
  return (
    <Card id="latest-notices">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Megaphone className="size-4" />
          {t("noticesTitle")}
        </CardTitle>
      </CardHeader>
      <CardContent>
        <ul className="divide-y text-sm">
          {rows.map((n) => (
            <li key={n.id} className="py-2">
              <details>
                <summary className="flex cursor-pointer list-none flex-wrap items-baseline justify-between gap-2">
                  <span className="font-medium">{n.title}</span>
                  <span className="text-xs text-muted-foreground">{format.dateTime(n.publishedAt!, { dateStyle: "medium", timeZone: "Asia/Dhaka" })}</span>
                </summary>
                <p className="mt-1 whitespace-pre-wrap text-muted-foreground">{n.body}</p>
                {n.attachmentUrl && (
                  <a href={signedFileUrl(n.attachmentUrl) ?? "#"} target="_blank" rel="noopener" className="mt-1 inline-flex items-center gap-1 underline">
                    <FileText className="size-4" />
                    {t("noticePdf")}
                  </a>
                )}
              </details>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}

function Tile({ icon, label, value, sub, href, tone, id }: { icon: React.ReactNode; label: string; value: string; sub?: string; href?: string; tone?: "bad" | "good" | "warn"; id: string }) {
  const body = (
    <>
      <div className="flex items-center gap-1 text-xs text-muted-foreground">{icon}{label}</div>
      <div className={cn("text-xl font-semibold tabular-nums", tone === "bad" && "text-destructive", tone === "good" && "text-emerald-700 dark:text-emerald-400", tone === "warn" && "text-amber-700 dark:text-amber-400")}>{value}</div>
      {sub && <div className="text-xs text-muted-foreground">{sub}</div>}
    </>
  );
  return href ? <Link href={href} className="rounded-lg border p-3 hover:bg-muted/50" data-tile={id}>{body}</Link> : <div className="rounded-lg border p-3" data-tile={id}>{body}</div>;
}

/**
 * The school at a glance (office and admin): ছাত্র, ছাত্রী, শিক্ষক, কর্মচারী — each box opens the matching list —
 * and below it, students by class (and group, for classes that have groups).
 * Students: now studying (current session, active). Teachers / staff: active only; staff boxes for staff.manage.
 */
async function HeadCount({ staff }: { staff: boolean }) {
  const t = await getTranslations("dashboard.headCount");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  const { sdb } = await getSchoolDb();
  const [s, st] = await Promise.all([studentHeadCount(sdb), staff ? staffHeadCount(sdb) : null]);
  const n = (x: number) => format.number(x);
  const total = s.total;
  const name = (x: { nameBn: string; nameEn: string } | undefined) => (x ? (bn ? x.nameBn : x.nameEn) : "—");
  const list = (p: Record<string, string | number>) => {
    const q = new URLSearchParams(Object.entries(p).map(([k, v]) => [k, String(v)])).toString();
    return q ? `/admin/students?${q}` : "/admin/students";
  };
  const staffSub = (c: { male: number; female: number; blank: number }) =>
    [c.male && t("men", { n: c.male }), c.female && t("women", { n: c.female }), c.blank && t("noGender", { n: c.blank })].filter(Boolean).join(" · ") || undefined;
  const other = total.other > 0;
  // one cell: the number, linked to exactly those students
  const cell = (v: number, p: Record<string, string | number>, strong = false) => (
    <td className={cn("px-2 py-1.5 text-right tabular-nums", strong && "font-semibold")}>
      {v > 0 ? <Link href={list(p)} className="underline-offset-4 hover:underline">{n(v)}</Link> : <span className="text-muted-foreground">{n(0)}</span>}
    </td>
  );

  return (
    <section id="head-count" aria-labelledby="head-count-title" className="space-y-3">
      <h2 id="head-count-title" className="sr-only">{t("title")}</h2>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Tile id="boys" icon={<Users className="size-3.5" />} label={t("boys")} value={t("people", { n: total.male })} sub={t("share", { pct: percent(total.male, total.total) })} href={list({ gender: "MALE" })} />
        <Tile id="girls" icon={<Users className="size-3.5" />} label={t("girls")} value={t("people", { n: total.female })} sub={t("share", { pct: percent(total.female, total.total) }) + (other ? ` · ${t("other", { n: total.other })}` : "")} href={list({ gender: "FEMALE" })} />
        {st && <Tile id="teachers" icon={<GraduationCap className="size-3.5" />} label={t("teachers")} value={t("people", { n: st.teachers.total })} sub={staffSub(st.teachers)} href="/admin/staff?category=TEACHER" />}
        {st && <Tile id="staff" icon={<UserRound className="size-3.5" />} label={t("staff")} value={t("people", { n: st.staff.total })} sub={staffSub(st.staff)} href="/admin/staff?category=STAFF" />}
      </div>
      {s.rows.length > 0 && (
        <Card id="class-gender">
          <CardHeader className="pb-2">
            <CardTitle className="text-base">{t("byClass")}</CardTitle>
            <CardDescription>{t("byClassHint")}</CardDescription>
          </CardHeader>
          <CardContent className="px-3 sm:px-6">
            <div className="overflow-x-auto rounded-md border">
              <table className="w-full text-sm">
                <thead className="bg-muted/50 text-xs text-muted-foreground">
                  <tr>
                    <th scope="col" className="px-2 py-1.5 text-left font-medium">{t("class")}</th>
                    <th scope="col" className="px-2 py-1.5 text-right font-medium">{t("boys")}</th>
                    <th scope="col" className="px-2 py-1.5 text-right font-medium">{t("girls")}</th>
                    {other && <th scope="col" className="px-2 py-1.5 text-right font-medium">{t("others")}</th>}
                    <th scope="col" className="px-2 py-1.5 text-right font-medium">{t("total")}</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {s.rows.map((r) => (
                    <Fragment key={r.classId}>
                      <tr data-class={r.classId}>
                        <th scope="row" className="px-2 py-1.5 text-left font-medium">{name(s.classes.get(r.classId))}</th>
                        {cell(r.male, { classId: r.classId, gender: "MALE" })}
                        {cell(r.female, { classId: r.classId, gender: "FEMALE" })}
                        {other && cell(r.other, { classId: r.classId, gender: "OTHER" })}
                        {cell(r.total, { classId: r.classId }, true)}
                      </tr>
                      {r.groups.map((g) => {
                        // the "no group" line can't be a filter (there is no ?groupId=none) — plain numbers
                        const at = (extra: Record<string, string>) => (g.groupId === null ? null : { classId: r.classId, groupId: g.groupId, ...extra });
                        const plain = (v: number) => <td className="px-2 py-1 text-right tabular-nums text-muted-foreground">{n(v)}</td>;
                        const c = (v: number, extra: Record<string, string> = {}) => { const p = at(extra); return p ? cell(v, p) : plain(v); };
                        return (
                          <tr key={g.groupId ?? "none"} data-group={g.groupId ?? "none"} className="text-xs text-muted-foreground">
                            <th scope="row" className="py-1 pl-6 pr-2 text-left font-normal">{g.groupId === null ? t("noGroup") : name(s.groups.get(g.groupId))}</th>
                            {c(g.male, { gender: "MALE" })}
                            {c(g.female, { gender: "FEMALE" })}
                            {other && c(g.other, { gender: "OTHER" })}
                            {c(g.total)}
                          </tr>
                        );
                      })}
                    </Fragment>
                  ))}
                </tbody>
                <tfoot className="border-t-2 bg-muted/30 font-semibold">
                  <tr>
                    <th scope="row" className="px-2 py-1.5 text-left">{t("total")}</th>
                    {cell(total.male, { gender: "MALE" }, true)}
                    {cell(total.female, { gender: "FEMALE" }, true)}
                    {other && cell(total.other, { gender: "OTHER" }, true)}
                    {cell(total.total, {}, true)}
                  </tr>
                </tfoot>
              </table>
            </div>
          </CardContent>
        </Card>
      )}
    </section>
  );
}

/** The school's numbers (admin). */
async function Overview({ attendance, sms }: { attendance: boolean; sms: boolean }) {
  const t = await getTranslations("dashboard");
  const format = await getFormatter();
  const { sdb } = await getSchoolDb();
  await connection();
  const now = new Date();
  const o = await schoolOverview(sdb, toDhakaYmd(now), now);
  const n = (x: number) => format.number(x);
  const a = o.attendance;
  const sub = o.subscription;
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3" id="overview">
      {attendance && <Tile
        id="attendance" icon={<CalendarCheck className="size-3.5" />} label={t("todayAttendance")}
        value={a.off ? t("dayOff") : a.rate === null ? "—" : `${n(a.rate)}%`}
        sub={a.off ? undefined : t("attendanceSub", { taken: a.sectionsTaken, sections: a.sections, absent: a.absent })}
        tone={!a.off && a.rate !== null && a.rate < 75 ? "bad" : undefined} href="/admin/attendance"
      />}
      {sms && <Tile id="sms" icon={<MessageSquare className="size-3.5" />} label={t("smsCredits")} value={n(o.smsCredits)} tone={o.smsCredits < LOW_CREDITS ? "warn" : undefined} sub={o.smsCredits < LOW_CREDITS ? t("smsLow") : undefined} href="/admin/sms/logs" />}
      <Tile
        id="subscription" icon={<CreditCard className="size-3.5" />} label={t("subscription")}
        value={!sub ? "—" : sub.phase === "suspended" ? t("viewOnly") : sub.phase === "grace" ? t("graceLeft", { n: sub.graceDaysLeft ?? 0 }) : t("daysLeft", { n: sub.daysLeft ?? 0 })}
        sub={sub ? t("subscriptionSub", { plan: sub.plan, until: format.dateTime(sub.phase === "grace" && sub.graceEndsAt ? sub.graceEndsAt : sub.endsAt, { dateStyle: "medium", timeZone: "Asia/Dhaka" }) }) : undefined}
        tone={!sub ? undefined : sub.phase === "suspended" || sub.phase === "grace" ? "bad" : sub.daysLeft !== null && sub.daysLeft <= 15 ? "warn" : undefined}
      />
    </div>
  );
}

/** Money (admin, accountant). */
async function Money() {
  const t = await getTranslations("dashboard");
  const format = await getFormatter();
  const { sdb } = await getSchoolDb();
  await connection();
  const m = await moneyOverview(sdb, toDhakaYmd(new Date()));
  const taka = (x: string) => format.number(Number(x), { style: "currency", currency: "BDT", maximumFractionDigits: 0 });
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3" id="money">
      <Tile id="today" icon={<Wallet className="size-3.5" />} label={t("collectedToday")} value={taka(m.today.total)} sub={t("receipts", { n: m.today.count, yesterday: taka(m.yesterday) })} href="/admin/fees/payments" />
      <Tile id="month" icon={<Wallet className="size-3.5" />} label={t("collectedMonth")} value={taka(m.month.total)} sub={t("receiptsMonth", { n: m.month.count })} href={`/admin/fees/reports?view=collection&from=${toDhakaYmd(new Date()).slice(0, 7)}-01`} />
      <Tile id="dues" icon={<Wallet className="size-3.5" />} label={t("duesTotal")} value={taka(m.dues.total)} sub={t("duesStudents", { n: m.dues.students })} tone={Number(m.dues.total) > 0 ? "bad" : "good"} href="/admin/fees/reports?view=dues" />
    </div>
  );
}

/** Today's attendance still to take in the user's sections. */
async function Pending({ user }: { user: { id: number; roles: Parameters<typeof pendingAttendance>[1]["roles"] } }) {
  const t = await getTranslations("dashboard");
  const bn = (await getLocale()) === "bn";
  const { sdb } = await getSchoolDb();
  await connection();
  const p = await pendingAttendance(sdb, user, toDhakaYmd(new Date()));
  if (p.off || p.sections.length === 0) return null;
  return (
    <Card id="pending-attendance">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base"><CalendarCheck className="size-4" />{t("pendingTitle", { n: p.sections.length })}</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-wrap gap-2">
        {p.sections.slice(0, 12).map((s) => (
          <Link key={s.id} href={`/admin/attendance?section=${s.id}`} className="rounded-md border px-3 py-1.5 text-sm hover:bg-muted" data-section={s.id}>
            {bn ? s.class.nameBn : s.class.nameEn} — {s.name}
          </Link>
        ))}
        {p.sections.length > 12 && <span className="px-2 py-1.5 text-sm text-muted-foreground">{t("andMore", { n: p.sections.length - 12 })}</span>}
      </CardContent>
    </Card>
  );
}
