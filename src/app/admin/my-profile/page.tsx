// /admin/my-profile — a teacher's or staff member's own profile (T11.5): what the office keeps (read
// only), the PDS, and asking for changes to their contact, addresses, exams passed and trainings
// (the office approves them). Only their own staff row: found from the login, never from the URL.
import { PasswordChangedNote } from "@/components/auth/password-changed-note";
import { Suspense } from "react";
import { connection } from "next/server";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { getSchoolDb } from "@/lib/tenant";
import { hasFeature, requirePermission } from "@/server/auth/dal";
import { toDhakaYmd } from "@/lib/dates";
import { hoursText } from "@/server/services/ta-month";
import { myStaffMonth } from "@/server/time-attendance/reports";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { myChanges, ownStaff } from "@/server/staff/change-requests";
import { askAddressAction, askContactAction, askRemoveRowAction, askRowAction, withdrawChangeAction } from "@/server/staff/change-request-actions";
import { getProfile } from "@/server/staff/profile";
import { maskedAccount } from "@/server/staff/profile-schema";
import { ChangeView, changeTitle } from "../staff/_components/change-view";
import { AddressForm, ContactForm, RowsEditor } from "../staff/_components/profile-forms";
import { addressValues, profileRows } from "../staff/_components/profile-rows";
import { PdsLink } from "../staff/[id]/_components/profile-page";
import { WithdrawButton } from "./_components/withdraw-button";

export default function MyProfilePage() {
  return (
    <div className="max-w-4xl space-y-4">
      <Suspense fallback={null}><PasswordChangedNote /></Suspense>
      <Suspense fallback={<Skeleton className="h-[36rem] w-full" />}>
        <MyProfile />
      </Suspense>
    </div>
  );
}

async function MyProfile() {
  const user = await requirePermission("profile.own");
  await connection();
  const { sdb } = await getSchoolDb();
  const t = await getTranslations("myProfile");
  const tp = await getTranslations("staffProfile");
  const tc = await getTranslations("staffChanges");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  const own = await ownStaff(sdb, user.id);
  const p = own ? await getProfile(sdb, own.id) : null;
  if (!p) {
    return (
      <>
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
        <p className="rounded-md border p-4 text-sm text-muted-foreground" id="no-staff">{t("noStaff")}</p>
      </>
    );
  }
  const s = (x: string | number | null | undefined) => (x === null || x === undefined ? "" : String(x));
  const ymd = (d: string | null) => (d ? format.dateTime(new Date(`${d}T00:00:00Z`), { dateStyle: "long", timeZone: "UTC" }) : "—");
  const changes = await myChanges(sdb, p.id);
  const ask = (kind: "education" | "training") => profileRows(p, kind, (id) => ({ edit: askRowAction.bind(null, kind, id), remove: askRemoveRowAction.bind(null, kind, id) }));
  const [educations, trainings] = await Promise.all([ask("education"), ask("training")]);
  const facts: [string, string][] = [
    [tp("f.designation"), p.designation],
    [tp("f.joiningDate"), ymd(p.joiningDate)],
    [tp("f.dateOfBirth"), ymd(p.dateOfBirth)],
    [tp("f.phone"), p.phone],
    [tp("f.bankAccountNo"), p.bankAccountLast4 ? `${s(p.bankName)} ${maskedAccount(p.bankAccountLast4)}` : "—"],
  ];

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-semibold" id="staff-name">{bn ? (p.nameBn ?? p.nameEn) : p.nameEn}</h1>
          <Badge variant="outline">{tp(`category.${p.category}`)}</Badge>
        </div>
        <PdsLink staffId={p.id} label={tp("pdsPdf")} />
      </div>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t("keptTitle")}</CardTitle>
          <CardDescription>{t("keptHint")}</CardDescription>
        </CardHeader>
        <CardContent>
          <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
            {facts.map(([k, v]) => (
              <div key={k} className="flex justify-between gap-2 border-b py-1"><dt className="text-muted-foreground">{k}</dt><dd className="text-right">{v}</dd></div>
            ))}
          </dl>
        </CardContent>
      </Card>

      {changes.length > 0 && (
        <Card id="my-requests">
          <CardHeader><CardTitle className="text-base">{t("requestsTitle")}</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            {await Promise.all(changes.map(async (c) => (
              <div key={c.id} className="space-y-2 rounded-md border p-3" data-request={c.id}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium">{await changeTitle(c)}</span>
                  <span className="flex items-center gap-2">
                    <Badge variant={c.status === "PENDING" ? "outline" : "secondary"}>{tc(`status.${c.status}`)}</Badge>
                    {c.status === "PENDING" && <WithdrawButton action={withdrawChangeAction.bind(null, c.id)} />}
                  </span>
                </div>
                {c.status === "PENDING" && <ChangeView c={c} />}
                {c.status === "DECLINED" && c.note && <p className="text-sm text-destructive">{tc("declinedBecause", { note: c.note })}</p>}
              </div>
            )))}
          </CardContent>
        </Card>
      )}

      <p className="text-sm text-muted-foreground">{t("askHint")}</p>
      <Card>
        <CardHeader><CardTitle className="text-base">{tp("contactTitle")}</CardTitle></CardHeader>
        <CardContent>
          <ContactForm self action={askContactAction} submitLabel={tp("ask")} initial={{ phone: p.phone, email: s(p.email), emergencyName: s(p.emergencyName), emergencyRelation: s(p.emergencyRelation), emergencyPhone: s(p.emergencyPhone) }} />
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle className="text-base">{tp("addressTitle")}</CardTitle></CardHeader>
        <CardContent>
          <AddressForm action={askAddressAction} submitLabel={tp("ask")} initial={addressValues(p)} />
        </CardContent>
      </Card>
      {(["education", "training"] as const).map((kind) => {
        const rows = kind === "education" ? educations : trainings;
        return (
          <Card key={kind}>
            <CardHeader>
              <CardTitle className="text-base">{tp(`${kind}Title`)}</CardTitle>
              <CardDescription>{tp(`${kind}Hint`)}</CardDescription>
            </CardHeader>
            <CardContent>
              <RowsEditor ask key={rows.map((r) => r.id).join(",")} kind={kind} rows={rows} addAction={askRowAction.bind(null, kind, 0)} />
            </CardContent>
          </Card>
        );
      })}
      {(await hasFeature(user, "timeAttendance")) && <MyMachineMonth staffId={p.id} />}
    </>
  );
}

/** T23.7: the staff member's own days this month from the machines (only their own staff row). */
async function MyMachineMonth({ staffId }: { staffId: number }) {
  const t = await getTranslations("myProfile.machine");
  const ts = await getTranslations("staffAttendance.status");
  const format = await getFormatter();
  const { sdb } = await getSchoolDb();
  const m = await myStaffMonth(sdb, staffId, toDhakaYmd(new Date()).slice(0, 7));
  if (!m.days.length) return null;
  const time = (d: Date | null) => (d ? format.dateTime(d, { hour: "numeric", minute: "2-digit", timeZone: "Asia/Dhaka" }) : "—");
  return (
    <Card id="my-machine-month">
      <CardHeader>
        <CardTitle className="text-base">{t("title")}</CardTitle>
        <CardDescription>{t("totals", { late: m.lateMinutes, early: m.earlyMinutes, worked: hoursText(m.workedMinutes), half: m.halfDays })}</CardDescription>
      </CardHeader>
      <CardContent>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("date")}</TableHead>
              <TableHead>{t("in")}</TableHead>
              <TableHead>{t("out")}</TableHead>
              <TableHead>{t("late")}</TableHead>
              <TableHead>{t("status")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {m.days.map((d) => (
              <TableRow key={d.date}>
                <TableCell>{format.dateTime(new Date(`${d.date}T00:00:00Z`), { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" })}</TableCell>
                <TableCell className="tabular-nums">{time(d.inAt)}</TableCell>
                <TableCell className="tabular-nums">{time(d.outAt)}</TableCell>
                <TableCell className="tabular-nums">{d.lateMinutes ? t("minutes", { n: d.lateMinutes }) : "—"}</TableCell>
                <TableCell>{ts(d.status)}{d.halfDay && ` · ${t("halfDay")}`}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}
