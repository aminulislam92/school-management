// /portal — the portal's home (T5.13; the full summary — today's attendance, dues, latest
// result — comes in T5.14): who is shown, and the notices meant for them.
import { Suspense } from "react";
import { connection } from "next/server";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { FileText, Megaphone } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { noticesFor } from "@/server/notices/notices";
import { requirePortal } from "@/server/portal/children";
import { signedFileUrl } from "@/server/storage/signed-url";
import { NoChild } from "./_components/no-child";

export default function PortalHome() {
  return (
    <Suspense fallback={<Skeleton className="h-64 w-full" />}>
      <Home />
    </Suspense>
  );
}

async function Home() {
  const p = await requirePortal();
  if (!p.child) return <NoChild />;
  const t = await getTranslations("portal");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  await connection(); // signed links use the current time
  const c = p.child;
  const notices = await noticesFor(p.sdb, { kind: "family", classIds: c.classId ? [c.classId] : [], sectionIds: c.sectionId ? [c.sectionId] : [] }, 5);
  return (
    <div className="space-y-4">
      <Card id="child-card">
        <CardContent className="flex items-center gap-3 pt-6">
          {c.photoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element -- small, private, signed
            <img src={signedFileUrl(c.photoUrl) ?? ""} alt="" className="size-16 rounded-full object-cover" />
          ) : (
            <div className="flex size-16 items-center justify-center rounded-full bg-muted text-xl font-semibold">{(bn ? c.nameBn : c.nameEn).slice(0, 1)}</div>
          )}
          <div className="min-w-0">
            <p className="text-lg font-semibold">{bn ? c.nameBn : c.nameEn}</p>
            <p className="text-sm text-muted-foreground">{bn ? c.nameEn : c.nameBn}</p>
            <p className="text-sm">
              {c.className ? t("classLine", { cls: bn ? c.className.bn : c.className.en, section: c.sectionName ?? "", roll: c.roll ?? 0 }) : t("noClass")}
              <span className="ml-2 font-mono text-xs text-muted-foreground">{c.studentCode}</span>
            </p>
          </div>
        </CardContent>
      </Card>

      <Card id="portal-notices">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base"><Megaphone className="size-4" />{t("noticesTitle")}</CardTitle>
        </CardHeader>
        <CardContent>
          {notices.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t("noNotices")}</p>
          ) : (
            <ul className="divide-y text-sm">
              {notices.map((n) => (
                <li key={n.id} className="py-2">
                  <details>
                    <summary className="flex cursor-pointer list-none flex-wrap items-baseline justify-between gap-2">
                      <span className="font-medium">{n.title}</span>
                      <span className="text-xs text-muted-foreground">{format.dateTime(n.publishedAt!, { dateStyle: "medium", timeZone: "Asia/Dhaka" })}</span>
                    </summary>
                    <p className="mt-1 whitespace-pre-wrap text-muted-foreground">{n.body}</p>
                    {n.attachmentUrl && (
                      <a href={signedFileUrl(n.attachmentUrl) ?? "#"} target="_blank" rel="noopener" className="mt-1 inline-flex items-center gap-1 underline">
                        <FileText className="size-4" />{t("pdf")}
                      </a>
                    )}
                  </details>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
      <p className="text-center text-xs text-muted-foreground">{t("more")}</p>
    </div>
  );
}
