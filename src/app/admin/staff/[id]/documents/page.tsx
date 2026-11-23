// /admin/staff/[id]/documents — a staff member's papers (T11.3): private files, each opened through a
// signed address made after the office's permission was checked.
import { Suspense } from "react";
import { connection } from "next/server";
import { getFormatter, getTranslations } from "next-intl/server";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { listStaffDocuments, MAX_STAFF_DOCS } from "@/server/staff/documents";
import { removeStaffDocumentAction } from "@/server/staff/profile-actions";
import { signedFileUrl } from "@/server/storage/signed-url";
import { StaffDocuments } from "../../_components/staff-documents";
import { loadProfile, ProfileHead } from "../_components/profile-page";

type Params = Promise<{ id: string }>;

export default function DocumentsPage({ params }: { params: Params }) {
  return (
    <div className="max-w-4xl space-y-4">
      <Suspense fallback={<Skeleton className="h-[24rem] w-full" />}>
        <Documents params={params} />
      </Suspense>
    </div>
  );
}

async function Documents({ params }: { params: Params }) {
  const { p, sdb } = await loadProfile(params); // staff.manage checked here
  await connection(); // the signed addresses use the current time
  const t = await getTranslations("staffProfile.docs");
  const format = await getFormatter();
  const docs = await listStaffDocuments(sdb, p.id);
  return (
    <>
      <ProfileHead p={p} />
      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t("cardTitle")}</CardTitle>
          <CardDescription>{t("cardHint")}</CardDescription>
        </CardHeader>
        <CardContent>
          <StaffDocuments
            staffId={p.id}
            full={docs.length >= MAX_STAFF_DOCS}
            docs={docs.map((d) => ({
              id: d.id, kind: d.kind, title: d.title, url: signedFileUrl(d.fileKey), pdf: d.fileKey.endsWith(".pdf"),
              added: format.dateTime(d.createdAt, { dateStyle: "medium", timeZone: "Asia/Dhaka" }),
              remove: removeStaffDocumentAction.bind(null, p.id, d.id),
            }))}
          />
        </CardContent>
      </Card>
    </>
  );
}
