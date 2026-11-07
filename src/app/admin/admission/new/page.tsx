// /admin/admission/new — a new admission circular (T6.9). It starts as a draft.
import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { getLocale, getTranslations } from "next-intl/server";
import { ArrowLeft } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { addDays, toDhakaYmd } from "@/lib/dates";
import { getSchoolDb } from "@/lib/tenant";
import { requirePermission } from "@/server/auth/dal";
import { saveCircularAction } from "@/server/admission/admission-actions";
import { formNeeds } from "@/server/admission/admission-schema";
import { circularChoices } from "@/server/admission/circulars";
import { CircularForm } from "../_components/circular-form";

export default async function NewCircularPage() {
  const t = await getTranslations("onlineAdmission");
  return (
    <div className="max-w-4xl space-y-4">
      <Link href="/admin/admission" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" />{t("back")}</Link>
      <h1 className="text-2xl font-semibold">{t("new")}</h1>
      <Suspense fallback={<Skeleton className="h-[34rem] w-full" />}>
        <NewForm />
      </Suspense>
    </div>
  );
}

async function NewForm() {
  await requirePermission("admission.manage");
  const { sdb } = await getSchoolDb();
  const t = await getTranslations("onlineAdmission");
  const bn = (await getLocale()) === "bn";
  const { sessions, classes } = await circularChoices(sdb);
  await connection();
  const today = toDhakaYmd(new Date());
  if (sessions.length === 0 || classes.length === 0) {
    return <p className="rounded-md border p-6 text-sm text-muted-foreground" id="circular-setup">{t("setupFirst")}</p>;
  }
  return (
    <Card>
      <CardContent>
        <CircularForm
          action={saveCircularAction.bind(null, null)}
          sessions={sessions.map((s) => ({ id: s.id, name: s.name }))}
          classes={classes.map((c) => ({ id: c.id, name: bn ? c.nameBn : c.nameEn, applied: 0, ssc: formNeeds(c).ssc }))}
          initial={{ title: "", sessionId: String(sessions[0].id), applyFrom: today, applyTo: addDays(today, 20), ageOn: "", notes: "" }}
        />
      </CardContent>
    </Card>
  );
}
