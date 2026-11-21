// What every tab of the staff profile starts with: the office's permission, the staff member (this
// school's only: sdb), their name and the tabs; the tab draws the rest.
import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { ArrowLeft } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { getSchoolDb } from "@/lib/tenant";
import { requirePermission } from "@/server/auth/dal";
import { getProfile, type Profile } from "@/server/staff/profile";
import { ProfileTabs } from "./profile-tabs";

export async function loadProfile(params: Promise<{ id: string }>) {
  const me = await requirePermission("staff.manage");
  const { school, sdb } = await getSchoolDb();
  const id = Number((await params).id);
  const p = Number.isInteger(id) && id > 0 ? await getProfile(sdb, id) : null;
  if (!p) notFound();
  return { me, school, sdb, p };
}

export async function ProfileHead({ p }: { p: Profile }) {
  const t = await getTranslations("staffPage");
  const tp = await getTranslations("staffProfile");
  const bn = (await getLocale()) === "bn";
  return (
    <div className="space-y-3">
      <Link href="/admin/staff" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" />
        {t("back")}
      </Link>
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-2xl font-semibold" id="staff-name">{bn ? (p.nameBn ?? p.nameEn) : p.nameEn}</h1>
        <Badge variant="outline">{tp(`category.${p.category}`)}</Badge>
        {!p.isActive && <Badge variant="outline">{t("inactive")}</Badge>}
      </div>
      <p className="text-sm text-muted-foreground">{p.designation} · {p.phone}</p>
      <ProfileTabs staffId={p.id} />
    </div>
  );
}
