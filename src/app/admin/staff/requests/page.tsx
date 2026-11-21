// /admin/staff/requests — teachers' and staff's own profile changes waiting for the office (T11.5):
// each before → after, approve, or decline with a reason; the last decided below.
import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { ArrowLeft } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { getSchoolDb } from "@/lib/tenant";
import { requirePermission } from "@/server/auth/dal";
import { listChanges } from "@/server/staff/change-requests";
import { decideChangeAction } from "@/server/staff/change-request-actions";
import { ChangeView, changeTitle } from "../_components/change-view";
import { DecideForm } from "./_components/decide-form";

export default function StaffRequestsPage() {
  return (
    <div className="max-w-4xl space-y-4">
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <Requests />
      </Suspense>
    </div>
  );
}

async function Requests() {
  await requirePermission("staff.manage");
  await connection();
  const { sdb } = await getSchoolDb();
  const t = await getTranslations("staffChanges");
  const tb = await getTranslations("staffPage");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  const { waiting, decided } = await listChanges(sdb);
  const name = (s: { nameBn: string | null; nameEn: string }) => (bn ? (s.nameBn ?? s.nameEn) : s.nameEn);
  const when = (d: Date) => format.dateTime(d, { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Dhaka" });

  return (
    <>
      <Link href="/admin/staff" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" />{tb("back")}
      </Link>
      <div>
        <h1 className="text-2xl font-semibold">{t("officeTitle")}</h1>
        <p className="text-sm text-muted-foreground">{t("officeHint")}</p>
      </div>
      {waiting.length === 0 && <p className="rounded-md border p-4 text-sm text-muted-foreground" id="no-requests">{t("noneWaiting")}</p>}
      {await Promise.all(waiting.map(async (c) => (
        <Card key={c.id} data-request={c.id}>
          <CardHeader>
            <CardTitle className="text-base">
              <Link href={`/admin/staff/${c.staff.id}`} className="hover:underline">{name(c.staff)}</Link>
              <span className="font-normal text-muted-foreground"> · {c.staff.designation}</span>
            </CardTitle>
            <CardDescription>{await changeTitle(c)} · {when(c.createdAt)}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <ChangeView c={c} />
            <DecideForm action={decideChangeAction.bind(null, c.id)} />
          </CardContent>
        </Card>
      )))}
      {decided.length > 0 && (
        <Card>
          <CardHeader><CardTitle className="text-base">{t("decidedTitle")}</CardTitle></CardHeader>
          <CardContent>
            <ul className="divide-y text-sm" id="decided">
              {await Promise.all(decided.map(async (c) => (
                <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <span><span className="font-medium">{name(c.staff)}</span> · {await changeTitle(c)}</span>
                  <span className="flex items-center gap-2 text-muted-foreground">
                    <Badge variant={c.status === "APPROVED" ? "secondary" : "outline"}>{t(`status.${c.status}`)}</Badge>
                    {c.decidedAt && when(c.decidedAt)}
                    {c.note && <span>· {c.note}</span>}
                  </span>
                </li>
              )))}
            </ul>
          </CardContent>
        </Card>
      )}
    </>
  );
}
