// /admin/help — ask the platform for help (T6.16): a new request, and this school's requests with
// their status. School admins; open even in view-only mode.
import { Suspense } from "react";
import Link from "next/link";
import { getFormatter, getTranslations } from "next-intl/server";
import { HelpRequestForm } from "@/components/help/help-forms";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { getSchoolDb } from "@/lib/tenant";
import { requireUser } from "@/server/auth/dal";
import { can } from "@/server/auth/permissions";
import { listSchoolHelp } from "@/server/help/help";
import { createHelpRequestAction } from "@/server/help/help-actions";
import { redirect } from "next/navigation";

export default async function HelpPage() {
  const t = await getTranslations("help");
  return (
    <div className="max-w-4xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("hint")}</p>
      </div>
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <Help />
      </Suspense>
    </div>
  );
}

async function Help() {
  const user = await requireUser();
  if (!can(user.roles, "help.request")) redirect("/admin");
  const t = await getTranslations("help");
  const format = await getFormatter();
  const { sdb } = await getSchoolDb();
  const rows = await listSchoolHelp(sdb);
  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t("newTitle")}</CardTitle>
        </CardHeader>
        <CardContent>
          <HelpRequestForm action={createHelpRequestAction} />
        </CardContent>
      </Card>
      <section className="space-y-2">
        <h2 className="font-medium">{t("mine")}</h2>
        {rows.length === 0 ? (
          <p className="rounded-md border p-6 text-center text-sm text-muted-foreground">{t("none")}</p>
        ) : (
          <ul className="divide-y rounded-md border" id="help-list">
            {rows.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-2 px-4 py-3 text-sm">
                <span className="font-mono text-xs">{r.number}</span>
                <Link href={`/admin/help/${r.id}`} className="font-medium hover:underline">{r.subject}</Link>
                <Badge variant={r.status === "OPEN" || r.status === "IN_PROGRESS" ? "default" : "outline"}>{t(`statuses.${r.status}`)}</Badge>
                <span className="ml-auto text-xs text-muted-foreground">{t("answers", { n: r._count.replies })} · {format.dateTime(r.updatedAt, { dateStyle: "medium", timeZone: "Asia/Dhaka" })}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
