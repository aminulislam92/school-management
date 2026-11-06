// /portal/notices — the notices meant for the chosen child (everyone's, families', their class
// and section), newest first, with their PDFs (US-9.1 / 9.2, T5.17).
import { Suspense } from "react";
import { connection } from "next/server";
import { getFormatter, getTranslations } from "next-intl/server";
import { FileText } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { noticesFor } from "@/server/notices/notices";
import { requirePortal } from "@/server/portal/children";
import { signedFileUrl } from "@/server/storage/signed-url";
import { NoChild } from "../_components/no-child";

export default function PortalNoticesPage() {
  return (
    <Suspense fallback={<Skeleton className="h-80 w-full" />}>
      <Notices />
    </Suspense>
  );
}

async function Notices() {
  const p = await requirePortal();
  if (!p.child) return <NoChild />;
  const t = await getTranslations("portal");
  const format = await getFormatter();
  await connection(); // signed links use the current time
  const c = p.child;
  const rows = await noticesFor(p.sdb, { kind: "family", classIds: c.classId ? [c.classId] : [], sectionIds: c.sectionId ? [c.sectionId] : [] }, 50);
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">{t("noticesTitle")}</h1>
      {rows.length === 0 ? (
        <p className="rounded-md border p-6 text-center text-sm text-muted-foreground" id="notices-none">{t("noNotices")}</p>
      ) : (
        <div className="space-y-3" id="notices-list">
          {rows.map((n) => (
            <Card key={n.id} data-notice={n.id}>
              <CardContent className="space-y-2 pt-6">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h2 className="font-semibold">{n.title}</h2>
                  <span className="text-xs text-muted-foreground">{format.dateTime(n.publishedAt!, { dateStyle: "medium", timeZone: "Asia/Dhaka" })}</span>
                </div>
                <p className="whitespace-pre-wrap text-sm">{n.body}</p>
                {n.attachmentUrl && (
                  <a href={signedFileUrl(n.attachmentUrl) ?? "#"} target="_blank" rel="noopener" className="inline-flex items-center gap-1 text-sm font-medium underline">
                    <FileText className="size-4" />{t("pdf")}
                  </a>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
