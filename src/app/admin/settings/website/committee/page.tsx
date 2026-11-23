// /admin/settings/website/committee — the managing committee / governing body on the school's
// website: the heading, and the members (name, post, photo, phone shown only when ticked, order).
import { Suspense } from "react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { ArrowLeft } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { getSchoolDb } from "@/lib/tenant";
import { requirePermission } from "@/server/auth/dal";
import { listMembers } from "@/server/school/committee";
import { COMMITTEE_POSTS, MAX_MEMBERS, OCCUPATIONS } from "@/server/school/committee-schema";
import { fileUrl } from "@/server/storage";
import { CommitteeEditor } from "./committee-editor";

export default async function WebsiteCommitteePage() {
  const t = await getTranslations("websiteSettings.committee");
  return (
    <div className="space-y-6">
      <div>
        <Link href="/admin/settings/website" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" />{t("back")}</Link>
        <h1 className="mt-2 text-2xl font-semibold">{t("title")}</h1>
        <p className="max-w-3xl text-sm text-muted-foreground">{t("hint")}</p>
      </div>
      <Suspense fallback={<Skeleton className="h-96 w-full max-w-4xl" />}>
        <Committee />
      </Suspense>
    </div>
  );
}

async function Committee() {
  await requirePermission("settings.manage");
  const { sdb } = await getSchoolDb();
  const [members, site] = await Promise.all([listMembers(sdb), sdb.schoolWebsite.findFirst({ select: { committeeTitle: true } })]);
  return (
    <CommitteeEditor
      title={site?.committeeTitle ?? ""}
      max={MAX_MEMBERS}
      posts={[...COMMITTEE_POSTS]}
      occupations={[...OCCUPATIONS]}
      members={members.map((m) => ({
        id: m.id, name: m.name, post: m.post, phone: m.phone ?? "", showPhone: m.showPhone, photo: fileUrl(m.photoUrl),
        qualification: m.qualification ?? "", occupation: m.occupation ?? "", presentAddress: m.presentAddress ?? "", permanentAddress: m.permanentAddress ?? "", showAddress: m.showAddress,
      }))}
    />
  );
}
