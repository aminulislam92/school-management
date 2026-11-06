import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { FileText, Megaphone, UserX } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { toDhakaYmd } from "@/lib/dates";
import { getSchoolDb } from "@/lib/tenant";
import { leftThisSession, longAbsentees } from "@/server/attendance/streaks";
import { requireUser } from "@/server/auth/dal";
import { noticesFor } from "@/server/notices/notices";
import { signedFileUrl } from "@/server/storage/signed-url";
import { can, STAFF_ROLES } from "@/server/auth/permissions";

// School panel home. Real numbers (attendance, collection, dues) come in T5.18; for now:
// the latest notices for staff (T5.12), students absent many days in a row and who left this
// session (T5.8a).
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
      <Suspense fallback={<Skeleton className="h-24 w-full" />}>
        <LatestNotices />
      </Suspense>
      {can(user.roles, "attendance.take") && (
        <Suspense fallback={<Skeleton className="h-32 w-full" />}>
          <LongAbsent user={{ id: user.id, roles: user.roles }} />
        </Suspense>
      )}
      {can(user.roles, "student.write") && (
        <Suspense fallback={<Skeleton className="h-20 w-full" />}>
          <LeftCount />
        </Suspense>
      )}
      <Card>
        <CardHeader>
          <CardTitle>{t("dashboard.comingTitle")}</CardTitle>
          <CardDescription>{t("dashboard.comingText")}</CardDescription>
        </CardHeader>
      </Card>
    </div>
  );
}

const SHOW = 20;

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
