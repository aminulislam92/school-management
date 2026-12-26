// /portal/profile — the chosen child's details, read only (US-9.1 / 9.2, T5.14). A change goes
// through the school office. Guardians' NID numbers are not shown here.
import { PasswordChangedNote } from "@/components/auth/password-changed-note";
import { Suspense } from "react";
import { connection } from "next/server";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { dateOnly } from "@/lib/dates";
import { requirePortal } from "@/server/portal/children";
import { signedFileUrl } from "@/server/storage/signed-url";
import { getStudentProfile } from "@/server/students/profile";
import { NoChild } from "../_components/no-child";

export default function PortalProfilePage() {
  return (
    <div className="space-y-4">
      <Suspense fallback={null}><PasswordChangedNote /></Suspense>
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <Profile />
      </Suspense>
    </div>
  );
}

async function Profile() {
  const p = await requirePortal();
  if (!p.child) return <NoChild />;
  const s = await getStudentProfile(p.sdb, p.child.studentId); // p.child: always one of the user's own
  if (!s) return <NoChild />;
  const t = await getTranslations("portal");
  const f = await getTranslations("admissionForm");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  await connection(); // the photo's signed link uses the current time
  const date = (ymd: string) => format.dateTime(dateOnly(ymd), { dateStyle: "long", timeZone: "UTC" });
  const now = s.enrollments.find((e) => e.isCurrent) ?? s.enrollments[0];
  const rows: [string, string | null][] = [
    [t("studentId"), s.studentCode],
    [f("nameBn"), s.nameBn],
    [f("nameEn"), s.nameEn],
    [f("dateOfBirth"), date(s.dateOfBirth)],
    [f("gender"), f(`genders.${s.gender}`)],
    [f("religion"), f(`religions.${s.religion}`)],
    [f("bloodGroup"), s.bloodGroup ? s.bloodGroup.replace("_POS", "+").replace("_NEG", "−") : null],
    [f("admissionDate"), date(s.admissionDate)],
    [f("presentAddress"), s.presentAddress],
    [f("permanentAddress"), s.permanentAddress],
  ];
  return (
    <div className="space-y-4" id="portal-profile">
      <div className="flex items-center gap-3">
        {s.photoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- small, private, signed
          <img src={signedFileUrl(s.photoUrl) ?? ""} alt="" className="size-20 rounded-full object-cover" />
        ) : null}
        <div>
          <h1 className="text-xl font-semibold">{bn ? s.nameBn : s.nameEn}</h1>
          {now && <p className="text-sm text-muted-foreground">{t("classLine", { cls: bn ? now.class.nameBn : now.class.nameEn, section: now.section, roll: now.roll })} · {now.session}</p>}
        </div>
      </div>
      <Card>
        <CardContent className="pt-6">
          <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
            {rows.map(([k, v]) => (
              <div key={k}>
                <dt className="text-xs text-muted-foreground">{k}</dt>
                <dd>{v || "—"}</dd>
              </div>
            ))}
          </dl>
        </CardContent>
      </Card>
      {now && (now.group || now.fourth || now.electives.length > 0) && (
        <Card>
          <CardHeader><CardTitle className="text-base">{t("subjectsTitle")}</CardTitle></CardHeader>
          <CardContent className="space-y-1 text-sm">
            {now.group && <p>{t("group")}: {bn ? now.group.nameBn : now.group.nameEn}</p>}
            {now.electives.length > 0 && <p>{t("electives")}: {now.electives.map((x) => (bn ? x.nameBn : x.nameEn)).join(", ")}</p>}
            {now.fourth && <p>{t("fourth")}: {bn ? now.fourth.nameBn : now.fourth.nameEn}</p>}
          </CardContent>
        </Card>
      )}
      <Card>
        <CardHeader><CardTitle className="text-base">{t("guardiansTitle")}</CardTitle></CardHeader>
        <CardContent>
          <ul className="divide-y text-sm">
            {s.guardians.map((g) => (
              <li key={g.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span>{g.name} <span className="text-muted-foreground">· {(g.relation === "OTHER" && g.relationLabel ? g.relationLabel : f(`relations.${g.relation}`))}{g.isPrimary ? ` · ${t("primary")}` : ""}</span></span>
                <span className="font-mono text-xs">{g.phone}</span>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
      <p className="text-center text-xs text-muted-foreground">{t("changeHint")}</p>
    </div>
  );
}
