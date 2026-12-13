// What every tab of the staff profile starts with: the office's permission, the staff member (this
// school's only: sdb), their name and the tabs; the tab draws the rest.
import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { ArrowLeft, Award, FileDown, IdCard } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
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
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link href="/admin/staff" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="size-4" />
          {t("back")}
        </Link>
        <div className="flex flex-wrap gap-2">
          {p.isActive && <IdCardLink staffId={p.id} label={tp("idCard")} />}
          <PdsLink staffId={p.id} label={tp("pdsPdf")} />
          <Link href={`/admin/staff/${p.id}/certificate`} className={buttonVariants({ size: "sm", variant: "outline" })} id="staff-certificate">
            <Award className="size-4" />{tp("certificate")}
          </Link>
        </div>
      </div>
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

/** Their ID card (front above back, A4 landscape; or for a PVC card printer), opened in a new tab; active staff only. */
export function IdCardLink({ staffId, label }: { staffId: number; label: string }) {
  return (
    <>
      <a href={`/api/pdf/staff-id-cards?staffId=${staffId}`} target="_blank" rel="noopener" className={buttonVariants({ size: "sm", variant: "outline" })} id="staff-id-card">
        <IdCard className="size-4" />{label}
      </a>
      {/* the same card for a PVC card printer: one face per card-sized page */}
      <a href={`/api/pdf/staff-id-cards?staffId=${staffId}&layout=pvc`} target="_blank" rel="noopener" className={buttonVariants({ size: "sm", variant: "ghost" })} id="staff-id-card-pvc">
        PVC
      </a>
    </>
  );
}

/** The PDS as A4 (T11.4), opened in a new tab. */
export function PdsLink({ staffId, label }: { staffId: number; label: string }) {
  return (
    <a href={`/api/pdf/staff-profile/${staffId}`} target="_blank" rel="noopener" className={buttonVariants({ size: "sm", variant: "outline" })} id="pds-pdf">
      <FileDown className="size-4" />{label}
    </a>
  );
}
