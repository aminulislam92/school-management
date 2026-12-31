// /admin/students/[id]?tab=guardians
// One page, tabs in the address: each tab is a link, so a tab can be bookmarked and
// "Back" works. The fees tab is for the people who handle money (fee.collect). The results tab
// shows published results to everyone who may see the student; drafts only to reviewers.
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { ArrowLeft, ArrowRightLeft, CheckCircle2, FileBadge, IdCard, LogOut, Pencil, Phone, Printer, UserRound } from "lucide-react";
import { cn } from "cn";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { dateOnly, toDhakaYmd } from "@/lib/dates";
import { getSchoolDb } from "@/lib/tenant";
import { requirePermission } from "@/server/auth/dal";
import { can } from "@/server/auth/permissions";
import { signedFileUrl } from "@/server/storage/signed-url";
import { undoTcAction } from "@/server/students/leaving-actions";
import { linkGuardianAction, setPrimaryGuardianAction, unlinkGuardianAction } from "@/server/guardians/guardian-actions";
import { ageOn, MAX_GUARDIANS } from "@/server/students/admission-schema";
import { studentHistory } from "@/server/students/edit";
import { canSeeStudent, getStudentProfile, type StudentProfile } from "@/server/students/profile";
import { enrollmentSubjects } from "@/server/students/subject-list";
import { RowActionButton } from "../../academic/_components/row-action-button";
import { GuardianForm } from "../../guardians/_components/guardian-form";
import { StudentPhoto } from "../_components/student-photo";
import { StudentLoginCard } from "./student-login-card";
import { StudentAttendanceView } from "@/components/attendance/student-attendance-view";
import { studentAttendance } from "@/server/attendance/student";
import { studentFees } from "@/server/fees/student-fees";
import { studentResults } from "@/server/results/student-results";

const TABS = ["info", "guardians", "enrollments", "attendance", "fees", "results", "history"] as const;
type Tab = (typeof TABS)[number];

type Params = Promise<{ id: string }>;
type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default function StudentProfilePage({ params, searchParams }: { params: Params; searchParams: SearchParams }) {
  return (
    <div className="space-y-6">
      <Suspense fallback={<Skeleton className="h-[30rem] w-full max-w-5xl" />}>
        <Profile params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Profile({ params, searchParams }: { params: Params; searchParams: SearchParams }) {
  const user = await requirePermission("student.read");
  await connection(); // the age and the photo address depend on today
  const { sdb } = await getSchoolDb();
  const id = Number((await params).id);
  // Not in this school, or (for a teacher) not one of their students: the same "not found",
  // so nobody can find out which ids exist.
  if (!Number.isInteger(id) || id <= 0 || !(await canSeeStudent(sdb, user, id))) notFound();
  const p = await getStudentProfile(sdb, id);
  if (!p) notFound();

  const canWrite = can(user.roles, "student.write");
  const canPrint = can(user.roles, "certificate.print");
  // The change history is for the people who make changes (admin, office).
  const canFees = can(user.roles, "fee.collect");
  const tabs = TABS.filter((x) => (x !== "history" || canWrite) && (x !== "fees" || canFees));
  const sp = await searchParams;
  const tab: Tab = tabs.includes(sp.tab as Tab) ? (sp.tab as Tab) : "info";
  const saved = sp.saved === "1" ? "saved" : sp.saved === "0" ? "unchanged" : sp.saved === "tc" ? "tcDone" : sp.saved === "certificate" ? "certificateDone" : sp.saved === "classFix" ? "classFixed" : sp.saved === "classFixNoBills" ? "classFixedNoBills" : null;
  const t = await getTranslations("studentProfile");
  const bn = (await getLocale()) === "bn";
  const format = await getFormatter();
  const name = bn ? p.nameBn : p.nameEn;
  const now = p.enrollments.find((e) => e.isCurrent) ?? p.enrollments[0];
  const primary = p.guardians.find((g) => g.isPrimary) ?? p.guardians[0];
  const photo = signedFileUrl(p.photoUrl);
  // T13.3/T13.4: the student's certificates in the register, newest first (cancelled ones too, struck through)
  const certs = canPrint ? await sdb.certificate.findMany({ where: { studentId: p.id }, orderBy: { id: "desc" }, take: 10, select: { id: true, kind: true, number: true, status: true } }) : [];
  const tk = await getTranslations("certificates.kinds");

  return (
    <div className="max-w-5xl space-y-4">
      <Link href="/admin/students" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" />
        {t("back")}
      </Link>

      {saved && (
        <p id="saved" role="status" className="flex items-center gap-2 rounded-md border border-emerald-600/40 bg-emerald-50 p-3 text-sm text-emerald-900 dark:bg-emerald-950 dark:text-emerald-100">
          <CheckCircle2 className="size-4" />
          {t(saved)}
        </p>
      )}

      <Card>
        <CardContent className="flex flex-col gap-6 pt-6 sm:flex-row">
          {canWrite ? (
            <StudentPhoto size="md" studentId={p.id} name={name} url={photo} />
          ) : (
            <div className="flex h-40 w-30 shrink-0 items-center justify-center overflow-hidden rounded-md border bg-muted text-muted-foreground">
              {photo ? (
                // eslint-disable-next-line @next/next/no-img-element -- our own small, already-resized file
                <img src={photo} alt={name} className="size-full object-cover" />
              ) : (
                <UserRound className="size-12" />
              )}
            </div>
          )}
          <div className="min-w-0 flex-1 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <h1 id="student-name" className="text-2xl font-semibold">{name}</h1>
              {p.status !== "ACTIVE" && <Badge variant="outline">{t(`statuses.${p.status}`)}</Badge>}
              {canWrite && (
                <div className="ml-auto flex gap-1">
                  <Link href={`/admin/students/${p.id}/edit`} className={buttonVariants({ variant: "outline", size: "sm" })}>
                    <Pencil className="size-4" />
                    {t("edit")}
                  </Link>
                  {p.status === "ACTIVE" && (
                    <Link href={`/admin/students/${p.id}/class-fix`} id="class-fix-link" className={buttonVariants({ variant: "ghost", size: "sm" })}>
                      <ArrowRightLeft className="size-4" />
                      {t("classFix")}
                    </Link>
                  )}
                  <a id="admission-form-pdf" href={`/api/pdf/admission-form/${p.id}`} target="_blank" rel="noopener" className={buttonVariants({ variant: "ghost", size: "sm" })}>
                    <Printer className="size-4" />
                    {t("admissionForm")}
                  </a>
                  {p.status === "ACTIVE" && canPrint && (
                    // A file, not a page: opens the PDF in a new tab.
                    <a id="id-card" href={`/api/pdf/id-cards?studentId=${p.id}`} target="_blank" rel="noopener" className={buttonVariants({ variant: "ghost", size: "sm" })}>
                      <IdCard className="size-4" />
                      {t("idCard")}
                    </a>
                  )}
                  {p.status === "ACTIVE" && canPrint && (
                    <a id="id-card-pvc" href={`/api/pdf/id-cards?studentId=${p.id}&layout=pvc`} target="_blank" rel="noopener" className={buttonVariants({ variant: "ghost", size: "sm" })} title={t("idCardPvcHint")}>
                      PVC
                    </a>
                  )}
                  {canPrint && (
                    <Link href={`/admin/students/${p.id}/attestation`} className={buttonVariants({ variant: "ghost", size: "sm" })} id="give-attestation">
                      <FileBadge className="size-4" />
                      {t("giveAttestation")}
                    </Link>
                  )}
                  {canPrint && (
                    <Link href={`/admin/students/${p.id}/testimonial`} className={buttonVariants({ variant: "ghost", size: "sm" })} id="give-testimonial">
                      <FileBadge className="size-4" />
                      {t("giveTestimonial")}
                    </Link>
                  )}
                  {p.status === "ACTIVE" && (
                    <Link href={`/admin/students/${p.id}/tc`} className={buttonVariants({ variant: "ghost", size: "sm" })}>
                      <LogOut className="size-4" />
                      {t("giveTc")}
                    </Link>
                  )}
                </div>
              )}
            </div>
            {p.status === "LEFT" && (
              <div id="left-note" className="flex flex-wrap items-center gap-2 rounded-md border border-amber-500/50 bg-amber-50 p-2 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-100">
                <span>
                  {t("leftNote", {
                    date: p.leftAt ? format.dateTime(p.leftAt, { dateStyle: "medium", timeZone: "UTC" }) : "—",
                    reason: p.leftReason ?? "—",
                    kind: t(`leftKinds.${p.leftKind ?? "TC"}`),
                  })}
                </span>
                {canWrite && (
                  <span className="ml-auto">
                    <RowActionButton action={undoTcAction} fields={{ studentId: p.id }} label={t("undoTc")} confirmLabel={t("undoTcConfirm")} errors="tcErrors" variant="outline" />
                  </span>
                )}
              </div>
            )}
            {certs.length > 0 && (
              <div id="certificates" className="flex flex-wrap items-center gap-1.5 text-sm">
                <span className="text-muted-foreground">{t("certificates")}:</span>
                {certs.map((c) => (
                  <a key={c.id} id={`cert-${c.id}`} href={`/api/pdf/certificate/${c.id}`} target="_blank" rel="noopener" title={c.status === "CANCELLED" ? t("certificateCancelled") : t("certificatePrint")}
                    className={cn(buttonVariants({ variant: "outline", size: "sm" }), c.status === "CANCELLED" && "text-muted-foreground line-through")}>
                    <FileBadge className="size-4" />
                    {tk(c.kind)} · {c.number}
                  </a>
                ))}
              </div>
            )}
            <p className="text-sm text-muted-foreground">{bn ? p.nameEn : p.nameBn}</p>
            <dl id="summary" className="grid grid-cols-2 gap-x-6 gap-y-2 pt-2 text-sm sm:grid-cols-3">
              <Fact label={t("studentId")}><span className="font-mono">{p.studentCode}</span></Fact>
              <Fact label={t("classSection")}>
                {now ? `${bn ? now.class.nameBn : now.class.nameEn} · ${now.section}` : "—"}
              </Fact>
              <Fact label={t("roll")}>{now ? format.number(now.roll) : "—"}</Fact>
              {now?.group && <Fact label={t("group")}>{bn ? now.group.nameBn : now.group.nameEn}</Fact>}
              <Fact label={t("session")}>{now?.session ?? "—"}</Fact>
              <Fact label={t("guardianPhone")}>
                {primary ? (
                  <a href={`tel:${primary.phone}`} className="inline-flex items-center gap-1 tabular-nums hover:underline">
                    <Phone className="size-3.5" />
                    {primary.phone}
                  </a>
                ) : (
                  "—"
                )}
              </Fact>
            </dl>
          </div>
        </CardContent>
      </Card>

      {can(user.roles, "user.manage") && <StudentLoginCard studentId={p.id} />}

      <nav aria-label={t("tabsLabel")} className="flex gap-1 overflow-x-auto border-b">
        {tabs.map((x) => (
          <Link
            key={x}
            href={x === "info" ? `/admin/students/${p.id}` : `/admin/students/${p.id}?tab=${x}`}
            aria-current={x === tab ? "page" : undefined}
            className={cn(
              "-mb-px border-b-2 px-3 py-2 text-sm whitespace-nowrap",
              x === tab ? "border-primary font-medium" : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            {t(`tabs.${x}`)}
          </Link>
        ))}
      </nav>

      <div id={`tab-${tab}`}>
        {tab === "info" && <InfoTab p={p} />}
        {tab === "guardians" && <GuardiansTab p={p} canWrite={canWrite} />}
        {tab === "enrollments" && <EnrollmentsTab p={p} />}
        {tab === "history" && <HistoryTab studentId={p.id} />}
        {tab === "attendance" && <AttendanceTab studentId={p.id} month={typeof sp.month === "string" ? sp.month : undefined} />}
        {tab === "fees" && <FeesTab studentId={p.id} />}
        {tab === "results" && <ResultsTab studentId={p.id} staffView={can(user.roles, "result.review")} />}
      </div>
    </div>
  );
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="truncate">{children}</dd>
    </div>
  );
}

const blood = (b: string | null) => (b ? b.replace("_POS", "+").replace("_NEG", "−") : null);

async function InfoTab({ p }: { p: StudentProfile }) {
  const t = await getTranslations("studentProfile");
  const f = await getTranslations("admissionForm");
  const format = await getFormatter();
  const date = (ymd: string) => format.dateTime(dateOnly(ymd), { dateStyle: "long", timeZone: "UTC" });
  const age = ageOn(p.dateOfBirth, toDhakaYmd(new Date()));
  // "করিম উদ্দিন (Karim Uddin) · NID 1234567890 · কৃষক", or "(মৃত)"
  const parentLine = (name: string | null, x: { nameEn: string | null; nid: string | null; occupation: string | null; dead: boolean }) =>
    name ? (
      <>
        {name}
        {x.nameEn && <span className="text-muted-foreground"> ({x.nameEn})</span>}
        {x.dead && <span className="text-muted-foreground"> · {f("dead")}</span>}
        {x.nid && <span className="text-muted-foreground"> · {f("nid")} <span className="font-mono">{x.nid}</span></span>}
        {x.occupation && <span className="text-muted-foreground"> · {x.occupation}</span>}
      </>
    ) : (
      t("notGiven")
    );
  const rows: [string, React.ReactNode][] = [
    [f("dateOfBirth"), <>{date(p.dateOfBirth)} <span className="text-muted-foreground">({t("age", { n: age })})</span></>],
    [f("gender"), f(`genders.${p.gender}`)],
    [f("religion"), f(`religions.${p.religion}`)],
    [f("bloodGroup"), blood(p.bloodGroup) ?? t("notGiven")],
    [f("birthRegNo"), p.birthRegNo ? <span className="font-mono">{p.birthRegNo}</span> : t("notGiven")],
    [f("admissionDate"), date(p.admissionDate)],
    [t("previousSchool"), p.previousSchool ?? t("notGiven")],
    [f("fatherName"), parentLine(p.fatherName, p.father)],
    [f("motherName"), parentLine(p.motherName, p.mother)],
    [f("presentAddress"), p.presentAddress ?? t("notGiven")],
    [f("permanentAddress"), p.permanentAddress === p.presentAddress && p.presentAddress ? t("sameAsPresent") : (p.permanentAddress ?? t("notGiven"))],
  ];
  return (
    <Card>
      <CardContent className="pt-6">
        <dl className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
          {rows.map(([label, value]) => (
            <div key={label}>
              <dt className="text-xs text-muted-foreground">{label}</dt>
              <dd className="text-sm whitespace-pre-line">{value}</dd>
            </div>
          ))}
        </dl>
      </CardContent>
    </Card>
  );
}

async function GuardiansTab({ p, canWrite }: { p: StudentProfile; canWrite: boolean }) {
  const t = await getTranslations("studentProfile");
  const f = await getTranslations("admissionForm");
  const bn = (await getLocale()) === "bn";
  return (
    <div className="space-y-4">
      <div className="grid gap-4 md:grid-cols-2">
        {p.guardians.map((g) => (
          <Card key={g.id} data-guardian={g.phone}>
            <CardHeader>
              <CardTitle className="flex flex-wrap items-center gap-2 text-base">
                {g.name}
                <span className="text-sm font-normal text-muted-foreground">({(g.relation === "OTHER" && g.relationLabel ? g.relationLabel : f(`relations.${g.relation}`))})</span>
                {g.isPrimary && <Badge>{t("primary")}</Badge>}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-1 text-sm">
              <a href={`tel:${g.phone}`} className="inline-flex items-center gap-1 tabular-nums hover:underline">
                <Phone className="size-3.5" />
                {g.phone}
              </a>
              {g.occupation && <p>{f("occupation")}: {g.occupation}</p>}
              {g.nid && <p>{t("nid")}: <span className="font-mono">{g.nid}</span></p>}
              {canWrite && (
                <div className="flex flex-wrap items-center gap-1 pt-2">
                  {!g.isPrimary && (
                    <RowActionButton action={setPrimaryGuardianAction} fields={{ studentId: p.id, guardianId: g.id }} label={t("makePrimary")} variant="outline" errors="guardianErrors" />
                  )}
                  <Link href={`/admin/guardians/${g.id}`} className={buttonVariants({ variant: "ghost", size: "sm" })}>
                    {t("editGuardian")}
                  </Link>
                  {!g.isPrimary && (
                    <RowActionButton action={unlinkGuardianAction} fields={{ studentId: p.id, guardianId: g.id }} label={t("removeGuardian")} confirmLabel={t("removeGuardianConfirm")} errors="guardianErrors" />
                  )}
                </div>
              )}
            </CardContent>
          </Card>
        ))}
      </div>
      {p.guardians.length > 0 && <p className="text-xs text-muted-foreground">{t("primaryHint")}</p>}
      {canWrite && p.guardians.length < MAX_GUARDIANS && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">{t("addGuardian")}</CardTitle>
          </CardHeader>
          <CardContent>
            <GuardianForm mode="link" action={linkGuardianAction} studentId={p.id} />
          </CardContent>
        </Card>
      )}
      {p.siblings.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">{t("siblings")}</CardTitle>
          </CardHeader>
          <CardContent>
            <ul id="siblings" className="space-y-1 text-sm">
              {p.siblings.map((s) => (
                <li key={s.id}>
                  <span className="font-mono text-muted-foreground">{s.studentCode}</span>{" "}
                  {canWrite ? (
                    <Link href={`/admin/students/${s.id}`} className="hover:underline">{bn ? s.nameBn : s.nameEn}</Link>
                  ) : (
                    bn ? s.nameBn : s.nameEn
                  )}
                  {s.status !== "ACTIVE" && <Badge variant="outline" className="ml-2">{t(`statuses.${s.status}`)}</Badge>}
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

async function EnrollmentsTab({ p }: { p: StudentProfile }) {
  const t = await getTranslations("studentProfile");
  const bn = (await getLocale()) === "bn";
  const format = await getFormatter();
  const subj = (s: { nameBn: string; nameEn: string; code: string }) => `${s.code} ${bn ? s.nameBn : s.nameEn}`;
  // this year's whole list: compulsory, religion, electives, the 4th (and what doesn't add up)
  const current = p.enrollments.find((e) => e.isCurrent);
  const { sdb } = await getSchoolDb();
  const now = current ? await enrollmentSubjects(sdb, current.id) : null;
  const tl = await getTranslations("subjectList");
  return (
    <div className="space-y-3">
      {now && now.list.length > 0 && (
        <div className="rounded-md border p-3 text-sm" id="all-subjects">
          <p className="mb-2 font-medium">{t("allSubjects")}</p>
          <div className="flex flex-wrap gap-1.5">
            {now.list.map((x) => (
              <Badge key={x.code} variant={x.kind === "COMPULSORY" ? "secondary" : "outline"} className="font-normal">
                <span className="font-mono text-xs text-muted-foreground">{x.code}</span> {bn ? x.nameBn : x.nameEn}
                {x.kind !== "COMPULSORY" && <span className="text-xs text-muted-foreground">· {t(`subjectKinds.${x.kind}`)}</span>}
              </Badge>
            ))}
          </div>
          {now.problems.length > 0 && <p className="mt-2 text-xs text-destructive">{now.problems.map((x) => tl(`problems.${x.code}`, { n: x.n ?? 0, subject: x.subject ?? "" })).join(" · ")}</p>}
        </div>
      )}
      <div className="overflow-x-auto rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("session")}</TableHead>
              <TableHead>{t("classSection")}</TableHead>
              <TableHead className="text-right">{t("roll")}</TableHead>
              <TableHead>{t("subjects")}</TableHead>
              <TableHead>{t("enrollmentStatus")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {p.enrollments.map((e) => (
              <TableRow key={e.id} data-enrollment={e.session}>
                <TableCell>
                  {e.session}
                  {e.isCurrent && <Badge variant="outline" className="ml-2">{t("current")}</Badge>}
                </TableCell>
                <TableCell>
                  {bn ? e.class.nameBn : e.class.nameEn} · {e.section}
                  {e.group && <div className="text-xs text-muted-foreground">{bn ? e.group.nameBn : e.group.nameEn}</div>}
                </TableCell>
                <TableCell className="text-right tabular-nums">{format.number(e.roll)}</TableCell>
                <TableCell className="text-sm">
                  {e.electives.length === 0 && !e.fourth && <span className="text-muted-foreground">—</span>}
                  {e.electives.length > 0 && <div>{t("electives")}: {e.electives.map(subj).join(", ")}</div>}
                  {e.fourth && <div>{t("fourth")}: {subj(e.fourth)}</div>}
                </TableCell>
                <TableCell>{t(`enrollmentStatuses.${e.status}`)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}

// ── Change history ─────────────────────────────────────────────────────

const ENUM_FIELDS: Record<string, string> = { gender: "genders", religion: "religions" };
const DATE_FIELDS = new Set(["dateOfBirth", "admissionDate", "leftOn"]);
// Events with no "before" (someone was added / removed): just the name.
const ONE_SIDED = new Set(["guardianAdded", "guardianRemoved"]);

async function HistoryTab({ studentId }: { studentId: number }) {
  const { sdb } = await getSchoolDb();
  const rows = await studentHistory(sdb, studentId);
  const t = await getTranslations("studentHistory");
  const f = await getTranslations("admissionForm");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";

  const show = (key: string, v: unknown): string => {
    if (v === null || v === undefined || v === "") return "—";
    if (Array.isArray(v)) return v.length ? v.join(", ") : "—";
    if (ENUM_FIELDS[key]) return f(`${ENUM_FIELDS[key]}.${v}`);
    if (key === "bloodGroup") return String(v).replace("_POS", "+").replace("_NEG", "−");
    if (DATE_FIELDS.has(key)) return format.dateTime(dateOnly(String(v)), { dateStyle: "medium", timeZone: "UTC" });
    if (typeof v === "number") return format.number(v);
    return String(v);
  };
  const label = (key: string) => (t.has(`fields.${key}`) ? t(`fields.${key}`) : key);

  if (rows.length === 0) return <p className="rounded-md border p-6 text-center text-sm text-muted-foreground">{t("empty")}</p>;
  return (
    <ol id="history" className="space-y-3">
      {rows.map((r) => {
        const keys = Object.keys(r.after).filter((k) => k !== "photoUrl");
        const photo = "photoUrl" in r.after ? (r.after.photoUrl ? (r.before.photoUrl ? "photoChanged" : "photoAdded") : "photoRemoved") : null;
        return (
          <li key={r.id} data-history={r.action} className="rounded-md border p-3 text-sm">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <span className="font-medium">{t.has(`actions.${r.action}`) ? t(`actions.${r.action}`) : r.action}</span>
              <span className="text-xs text-muted-foreground">
                {format.dateTime(r.at, { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Dhaka" })}
                {" · "}
                {r.by ? (bn ? r.by.nameBn : r.by.nameEn) : t("unknownUser")}
              </span>
            </div>
            {r.action === "TC" && (
              <p className="mt-1 text-muted-foreground">
                {t("tcDetails", { date: show("leftOn", r.after.leftOn), reason: String(r.after.reason ?? "—") })}
              </p>
            )}
            {r.action === "CLASS_FIX" && (
              <p className="mt-1 text-muted-foreground">
                {(() => {
                  type P = { classBn?: string; classEn?: string; section?: string; roll?: number; groupBn?: string | null; groupEn?: string | null; fromClassBn?: string; fromClassEn?: string; fromSection?: string; fromRoll?: number };
                  const b = r.after as P;
                  return t("classFixDetails", {
                    fromClass: (bn ? b.fromClassBn : b.fromClassEn) ?? "—", fromSection: b.fromSection ?? "", fromRoll: show("roll", b.fromRoll),
                    toClass: (bn ? b.classBn : b.classEn) ?? "—", toSection: b.section ?? "", toRoll: show("roll", b.roll),
                    group: (bn ? b.groupBn : b.groupEn) ? `, ${bn ? b.groupBn : b.groupEn}` : "",
                  });
                })()}
              </p>
            )}
            {r.action === "SESSION_FIX" && (
              <p className="mt-1 text-muted-foreground">
                {(() => {
                  type P = { fromSession?: string; session?: string; classBn?: string; classEn?: string; section?: string; fromRoll?: number; roll?: number };
                  const b = r.after as P;
                  return t("sessionFixDetails", {
                    from: b.fromSession ?? "—", to: b.session ?? "—", cls: (bn ? b.classBn : b.classEn) ?? "—", section: b.section ?? "",
                    fromRoll: show("roll", b.fromRoll), toRoll: show("roll", b.roll),
                  });
                })()}
              </p>
            )}
            {r.action === "UPDATE" && (
              <ul className="mt-2 space-y-1">
                {photo && <li>{t(photo)}</li>}
                {keys.map((k) => (
                  <li key={k} className="grid gap-x-2 sm:grid-cols-[10rem_1fr]">
                    <span className="text-muted-foreground">{label(k)}</span>
                    {ONE_SIDED.has(k) ? (
                      <span>{show(k, r.after[k])}</span>
                    ) : (
                      <span>
                        <span className="text-muted-foreground line-through">{show(k, r.before[k])}</span>
                        {" → "}
                        <span>{show(k, r.after[k])}</span>
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </li>
        );
      })}
    </ol>
  );
}

const STATUS_STYLE: Record<string, string> = {
  PAID: "text-emerald-700 dark:text-emerald-400",
  PARTIAL: "text-amber-700 dark:text-amber-400",
  UNPAID: "text-destructive",
  CANCELLED: "text-muted-foreground line-through",
};

async function FeesTab({ studentId }: { studentId: number }) {
  const t = await getTranslations("studentFees");
  const tm = await getTranslations("receipt.methods");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  const { sdb } = await getSchoolDb();
  const f = await studentFees(sdb, studentId);
  const money = (m: string) => `${Number(m) < 0 ? "−" : ""}৳${format.number(Math.abs(Number(m)), { maximumFractionDigits: 2 })}`;
  const cell = (m: string) => (Number(m) === 0 ? "—" : money(m));
  const day = (ymd: string) => format.dateTime(dateOnly(ymd), { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  if (f.years.length === 0) return <p className="rounded-md border p-6 text-center text-sm text-muted-foreground">{t("none")}</p>;
  const collectFor = f.years.find((y) => y.invoices.some((i) => Number(i.due) > 0))?.enrollmentId;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="rounded-lg border p-3" id="fees-due">
          <p className="text-xs text-muted-foreground">{t("due")}</p>
          <p className={cn("text-xl font-semibold tabular-nums", Number(f.due) > 0 && "text-destructive")}>{money(f.due)}</p>
        </div>
        <div className="rounded-lg border p-3" id="fees-paid">
          <p className="text-xs text-muted-foreground">{t("paid")}</p>
          <p className="text-xl font-semibold tabular-nums">{money(f.paid)}</p>
        </div>
        {collectFor && (
          <Link href={`/admin/fees/collect?e=${collectFor}`} className={buttonVariants()} id="fees-collect">
            {t("collect")}
          </Link>
        )}
      </div>
      {f.years.map((y) => (
        <Card key={y.enrollmentId} data-enrollment={y.enrollmentId}>
          <CardHeader>
            <CardTitle className="text-base">
              {y.session} · {bn ? y.class.nameBn : y.class.nameEn} ({y.section}) · {t("roll", { roll: y.roll })}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {y.invoices.length > 0 && (
              <div className="overflow-x-auto rounded-md border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{t("invoice")}</TableHead>
                      <TableHead>{t("dueDate")}</TableHead>
                      <TableHead className="text-right">{t("fee")}</TableHead>
                      <TableHead className="text-right">{t("discount")}</TableHead>
                      <TableHead className="text-right">{t("late")}</TableHead>
                      <TableHead className="text-right">{t("paidCol")}</TableHead>
                      <TableHead className="text-right">{t("dueCol")}</TableHead>
                      <TableHead>{t("status")}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {y.invoices.map((i) => (
                      <TableRow key={i.id} data-invoice={i.id}>
                        <TableCell className="font-medium">{i.title}</TableCell>
                        <TableCell className="text-sm whitespace-nowrap">{day(i.dueDate)}</TableCell>
                        <TableCell className="text-right tabular-nums">{money(i.fee)}</TableCell>
                        <TableCell className="text-right tabular-nums">{cell(i.discount)}</TableCell>
                        <TableCell className="text-right tabular-nums">
                          {cell(i.late)}
                          {Number(i.waived) < 0 && <div className="text-xs text-muted-foreground">{t("waived", { amount: money(String(-Number(i.waived))) })}</div>}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">{cell(i.paid)}</TableCell>
                        <TableCell className="text-right font-medium tabular-nums">{cell(i.due)}</TableCell>
                        <TableCell className={cn("text-sm", STATUS_STYLE[i.status])}>{t(`statuses.${i.status}`)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
            {y.payments.length > 0 && (
              <div className="space-y-1">
                <p className="text-sm font-medium">{t("receipts")}</p>
                <ul className="divide-y rounded-md border text-sm">
                  {y.payments.map((pay) => (
                    <li key={pay.id} className={cn("flex flex-wrap items-center gap-x-3 px-3 py-2", pay.status === "VOID" && "text-muted-foreground")}>
                      <Link href={`/admin/fees/payments/${pay.id}`} className="font-mono text-xs font-medium hover:underline">{pay.receiptNo}</Link>
                      <span>{format.dateTime(pay.paidAt, { dateStyle: "medium", timeZone: "Asia/Dhaka" })}</span>
                      <span>{tm(pay.method)}</span>
                      {pay.status === "VOID" && <Badge variant="destructive">{t("void")}</Badge>}
                      <span className={cn("ml-auto tabular-nums", pay.status === "VOID" ? "line-through" : "font-medium")}>{money(pay.amount)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

async function AttendanceTab({ studentId, month }: { studentId: number; month: string | undefined }) {
  const t = await getTranslations("studentAttendance");
  const bn = (await getLocale()) === "bn";
  const { sdb } = await getSchoolDb();
  const data = await studentAttendance(sdb, studentId, month, toDhakaYmd(new Date()));
  if (!data) return <p className="rounded-md border p-6 text-center text-sm text-muted-foreground">{t("notEnrolled")}</p>;
  return <StudentAttendanceView data={data} bn={bn} href={(m) => `/admin/students/${studentId}?tab=attendance&month=${m}`} />;
}

async function ResultsTab({ studentId, staffView }: { studentId: number; staffView: boolean }) {
  const t = await getTranslations("studentResults");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  const name = (x: { nameBn: string | null; nameEn: string }) => (bn && x.nameBn ? x.nameBn : x.nameEn);
  const num = (n: number) => format.number(n, { maximumFractionDigits: 2 });
  const { sdb } = await getSchoolDb();
  const years = await studentResults(sdb, studentId, new Date(), { withDrafts: staffView });
  if (years.length === 0) return <p className="rounded-md border p-6 text-center text-sm text-muted-foreground" id="results-none">{t("none")}</p>;

  return (
    <div className="space-y-4">
      {years.map((y) => (
        <Card key={y.id} data-session={y.name}>
          <CardHeader>
            <CardTitle className="text-base">
              {y.name} · {name(y.class)} ({y.section}) · {t("roll", { roll: y.roll })}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {y.results.map((r) => (
              <details key={r.resultId} className="rounded-md border" data-result={r.resultId}>
                <summary className="flex cursor-pointer flex-wrap items-center gap-x-4 gap-y-1 px-3 py-2 text-sm hover:bg-muted/50">
                  <span className="min-w-36 font-medium">{r.kind === "FINAL" ? t("final") : r.exam}</span>
                  <span className="tabular-nums">
                    {t("gpa")} <b>{r.graded ? format.number(r.gpa, { minimumFractionDigits: 2 }) : "—"}</b> {r.letter}
                  </span>
                  <span className={r.passed ? "text-emerald-700 dark:text-emerald-400" : "text-destructive"}>{r.passed ? t("passed") : t("failedIn", { n: r.failedSubjects })}</span>
                  {r.merit && <span className="text-muted-foreground">{t("merit", { class: r.merit, section: r.sectionMerit ?? 0 })}</span>}
                  {r.state !== "PUBLISHED" && <Badge variant="outline">{t(`states.${r.state}`)}</Badge>}
                  {staffView && (
                    <a href={`/api/pdf/marksheet/${r.resultId}`} target="_blank" rel="noopener" className="ml-auto text-xs underline-offset-4 hover:underline" data-marksheet={r.resultId}>
                      {t("marksheet")}
                    </a>
                  )}
                </summary>
                <div className="overflow-x-auto border-t px-3 py-2">
                  <table className="w-full min-w-[28rem] text-sm">
                    <thead className="text-xs text-muted-foreground">
                      <tr className="text-left">
                        <th className="py-1 font-medium">{t("subject")}</th>
                        <th className="py-1 text-right font-medium">{t("marks")}</th>
                        <th className="py-1 pl-3 font-medium">{t("grade")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {r.subjects.map((s) => (
                        <tr key={s.key} className={cn("border-t", s.failed && !s.extra && "text-destructive")}>
                          <td className="py-1">
                            {name(s)} <span className="font-mono text-xs text-muted-foreground">{s.code}</span>
                            {s.fourth && <span className="ml-1 text-xs text-muted-foreground">({t("fourth")})</span>}
                            {s.extra && <span className="ml-1 text-xs text-muted-foreground">({t("notCounted")})</span>}
                          </td>
                          <td className="py-1 text-right tabular-nums">{s.absent ? t("absent") : s.missing ? t("missing") : `${num(s.obtained)} / ${num(s.full)}`}</td>
                          <td className="py-1 pl-3">{s.letter}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <p className="mt-1 text-xs text-muted-foreground">{t("total", { total: num(r.total), full: num(r.fullMarks) })}</p>
                </div>
              </details>
            ))}
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

