// /admin/settings/website/popups — the website's pop-up messages (T20.1): one shows a visit, the
// first switched-on one in this order, on the home page (or every page if ticked), from/until,
// closing by itself after a few seconds. settings.manage.
import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { ArrowLeft } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { getSchoolDb } from "@/lib/tenant";
import { requirePermission } from "@/server/auth/dal";
import { MAX_POPUPS, popupLocalInput, popupState } from "@/server/school/popup-rules";
import { listPopups } from "@/server/school/popups";
import { fileUrl } from "@/server/storage";
import { PopupsEditor } from "./popups-editor";

export default async function WebsitePopupsPage() {
  const t = await getTranslations("websiteSettings.popups");
  return (
    <div className="space-y-6">
      <div>
        <Link href="/admin/settings/website" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" />{t("back")}</Link>
        <h1 className="mt-2 text-2xl font-semibold">{t("title")}</h1>
        <p className="max-w-3xl text-sm text-muted-foreground">{t("hint")}</p>
      </div>
      <Suspense fallback={<Skeleton className="h-96 w-full max-w-4xl" />}>
        <Popups />
      </Suspense>
    </div>
  );
}

async function Popups() {
  await requirePermission("settings.manage");
  await connection(); // where each stands now
  const { sdb } = await getSchoolDb();
  const now = new Date();
  const rows = await listPopups(sdb);
  return (
    <PopupsEditor
      max={MAX_POPUPS}
      rows={rows.map((p) => ({
        id: p.id, title: p.title, body: p.body ?? "", linkLabel: p.linkLabel ?? "", linkUrl: p.linkUrl ?? "",
        startsAt: popupLocalInput(p.startsAt), endsAt: popupLocalInput(p.endsAt), autoCloseSec: p.autoCloseSec,
        everyPage: p.everyPage, isActive: p.isActive, image: fileUrl(p.imageUrl), state: popupState(p, now),
      }))}
    />
  );
}
