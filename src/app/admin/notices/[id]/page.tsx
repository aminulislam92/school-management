// /admin/notices/[id] — edit a notice, add its PDF, publish or take back; a draft can be deleted.
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { ArrowLeft, Megaphone, Trash2, Undo2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { getSchoolDb } from "@/lib/tenant";
import { requirePermission } from "@/server/auth/dal";
import { deleteNoticeAction, removeAttachmentAction, saveNoticeAction, setPublishedAction } from "@/server/notices/notice-actions";
import { getNotice, noticeTargets } from "@/server/notices/notices";
import { signedFileUrl } from "@/server/storage/signed-url";
import { AttachmentUpload } from "../_components/attachment-upload";
import { audienceText } from "../_components/audience";
import { NoticeForm } from "../_components/notice-form";

type Params = Promise<{ id: string }>;
type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default async function NoticePage({ params, searchParams }: { params: Params; searchParams: SearchParams }) {
  const t = await getTranslations("notices");
  return (
    <div className="max-w-3xl space-y-4">
      <Link href="/admin/notices" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" />{t("back")}</Link>
      <Suspense fallback={<Skeleton className="h-[30rem] w-full" />}>
        <Notice params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Notice({ params, searchParams }: { params: Params; searchParams: SearchParams }) {
  await requirePermission("notice.manage");
  const { sdb } = await getSchoolDb();
  const id = Number((await params).id);
  const n = Number.isInteger(id) && id > 0 ? await getNotice(sdb, id) : null;
  if (!n) notFound();
  const t = await getTranslations("notices");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  const targets = await noticeTargets(sdb);
  await connection(); // the PDF's signed link uses the current time
  const saved = (await searchParams).saved === "new";
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-semibold">{n.title}</h1>
        {n.publishedAt ? <Badge id="notice-state">{t("publishedOn", { when: format.dateTime(n.publishedAt, { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Dhaka" }) })}</Badge> : <Badge variant="outline" id="notice-state">{t("draft")}</Badge>}
      </div>
      <p className="text-sm text-muted-foreground">{audienceText(n, t, bn)}</p>
      {saved && <p role="status" className="text-sm text-emerald-700 dark:text-emerald-400" id="notice-created">{t("created")}</p>}

      <Card>
        <CardHeader><CardTitle className="text-base">{t("publishTitle")}</CardTitle></CardHeader>
        <CardContent className="flex flex-wrap items-center gap-3">
          {n.publishedAt ? (
            <form action={setPublishedAction.bind(null, n.id, false)}>
              <Button type="submit" variant="outline" id="notice-unpublish"><Undo2 className="size-4" />{t("unpublish")}</Button>
            </form>
          ) : (
            <form action={setPublishedAction.bind(null, n.id, true)}>
              <Button type="submit" id="notice-publish"><Megaphone className="size-4" />{t("publish")}</Button>
            </form>
          )}
          <p className="text-sm text-muted-foreground">{n.publishedAt ? t("publishedHint") : t("draftHint")}</p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle className="text-base">{t("edit")}</CardTitle></CardHeader>
        <CardContent>
          <NoticeForm
            action={saveNoticeAction.bind(null, n.id)}
            targets={targets.map((c) => ({ id: c.id, name: bn ? c.nameBn : c.nameEn, sections: c.sections }))}
            initial={{ title: n.title, body: n.body, audience: n.audience, classId: n.classId ? String(n.classId) : "", sectionId: n.sectionId ? String(n.sectionId) : "", onWebsite: n.onWebsite ? "on" : "" }}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle className="text-base">{t("pdfTitle")}</CardTitle></CardHeader>
        <CardContent>
          <AttachmentUpload noticeId={n.id} url={signedFileUrl(n.attachmentUrl)} remove={removeAttachmentAction.bind(null, n.id)} />
        </CardContent>
      </Card>

      {!n.publishedAt && (
        <details className="rounded-md border border-destructive/40 p-4" id="notice-delete">
          <summary className="cursor-pointer text-sm font-medium text-destructive">{t("deleteOpen")}</summary>
          <form action={deleteNoticeAction.bind(null, n.id)} className="mt-3 flex flex-wrap items-center gap-3">
            <p className="text-sm text-muted-foreground">{t("deleteHint")}</p>
            <Button type="submit" variant="destructive" size="sm"><Trash2 className="size-4" />{t("delete")}</Button>
          </form>
        </details>
      )}
    </div>
  );
}
