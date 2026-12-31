// The school's website and Google (T19.6), on the dashboard for those who manage settings: on
// Google / submitted, waiting / its own domain still to verify / a problem — and "submit again"
// (once a day). Hidden until the platform connects Google, and for demo and closed schools.
import { getFormatter, getTranslations } from "next-intl/server";
import { Globe } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { db } from "@/lib/db";
import { schoolOrigin, schoolSearchStatus } from "@/server/seo/search-console";
import { canAskAgain, searchState } from "@/server/seo/search-state";
import { schoolAskAgainAction } from "@/server/seo/search-actions";
import { AskAgainButton } from "./ask-again-button";

export async function GoogleCard({ schoolId, now }: { schoolId: number; now: Date }) {
  const [platform, school, row] = await Promise.all([
    db.platformSetting.findUnique({ where: { id: 1 }, select: { googleSaEmail: true, googleSaKeyEnc: true } }),
    db.school.findUnique({ where: { id: schoolId }, select: { code: true, customDomain: true, status: true, isDemo: true } }),
    schoolSearchStatus(schoolId),
  ]);
  if (!platform?.googleSaEmail || !platform.googleSaKeyEnc || !school || school.isDemo || school.status !== "ACTIVE") return null;
  const t = await getTranslations("home.google");
  const format = await getFormatter();
  const state = searchState(row);
  const origin = schoolOrigin(school);
  const day = (d: Date) => format.dateTime(d, { dateStyle: "medium", timeZone: "Asia/Dhaka" });
  return (
    <Card id="google-card" data-state={state} className={state === "notVerified" || state === "error" ? "border-amber-300 dark:border-amber-800" : undefined}>
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-base">
          <Globe className="size-4 text-muted-foreground" />
          {t(`title.${state}`)}
        </CardTitle>
        <CardDescription>
          {t(`hint.${state}`, { date: row?.homeLastCrawl ? day(row.homeLastCrawl) : row?.submittedAt ? day(row.submittedAt) : "" })}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-wrap items-center justify-between gap-3 text-sm">
        <a href={origin} target="_blank" rel="noreferrer" className="text-primary underline-offset-4 hover:underline">{origin.replace(/^https:\/\//, "")}</a>
        {state !== "onGoogle" && state !== "notVerified" && <AskAgainButton action={schoolAskAgainAction} allowed={canAskAgain(row?.schoolAskedAt ?? null, now)} />}
      </CardContent>
    </Card>
  );
}
