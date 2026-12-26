// The portal's frame (T5.13, mobile-first): school name and the user's menu on top, the child
// being shown (with "switch" when there are more), and the tabs (bottom bar on a phone).
// No auth decision here (layouts don't re-run on navigation): every page calls requirePortal().
import { Suspense } from "react";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { ArrowLeftRight, School } from "lucide-react";
import { LocaleSwitcher } from "@/components/locale-switcher";
import { ManualHelpButton, ManualTourRunner } from "@/components/manual/manual-tools";
import { NotificationBell } from "@/components/notifications/bell";
import { UserMenu } from "@/components/shell/user-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { getCurrentSchool } from "@/lib/tenant";
import { DemoBanner } from "@/components/demo/demo-banner";
import { requirePortal } from "@/server/portal/children";
import { feesAllowed } from "@/server/portal/summary";
import { PortalNav } from "./_components/portal-nav";
import { NO_INDEX } from "@/server/school/seo-text";

// The portal is private: search engines must not list it (T19.1).
export const metadata = NO_INDEX;

export default function PortalLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen w-full flex-col">
      <header className="sticky top-0 z-10 border-b bg-background">
        <Suspense fallback={null}>
          <DemoBanner />
        </Suspense>
        <Suspense fallback={null}>
          <ManualTourRunner frame="portal" />
        </Suspense>
        <div className="flex h-14 items-center gap-2 px-3 md:px-6">
          <School className="size-5 shrink-0" />
          <Suspense fallback={<Skeleton className="h-4 w-32" />}>
            <SchoolName />
          </Suspense>
          <div className="ml-auto flex items-center gap-1">
            <Suspense fallback={null}>
              <NotificationBell listHref="/portal/notifications" />
            </Suspense>
            <Suspense fallback={null}>
              <ManualHelpButton frame="portal" />
            </Suspense>
            <LocaleSwitcher short />
            <Suspense fallback={<Skeleton className="h-8 w-20" />}>
              <Me />
            </Suspense>
          </div>
        </div>
        <Suspense fallback={<Skeleton className="mx-3 mb-2 h-10" />}>
          <ChildBar />
        </Suspense>
        <Suspense fallback={null}>
          <Tabs />
        </Suspense>
      </header>
      <main className="mx-auto w-full max-w-3xl flex-1 p-4 pb-24 md:p-6 md:pb-6">{children}</main>
    </div>
  );
}

async function SchoolName() {
  const school = await getCurrentSchool();
  if (!school) return null;
  const bn = (await getLocale()) === "bn";
  return <span className="truncate text-sm font-semibold">{bn ? school.nameBn : school.nameEn}</span>;
}

async function Me() {
  const p = await requirePortal();
  const t = await getTranslations();
  const bn = (await getLocale()) === "bn";
  const guardianOnly = p.user.roles.every((r) => r === "GUARDIAN");
  return (
    <UserMenu
      name={(bn && p.user.nameBn) || p.user.nameEn || p.user.phone || ""}
      roleLabels={p.user.roles.map((r) => t(`roles.${r}`))}
      signOutLabel={t("auth.signOut")}
      changePasswordLabel={guardianOnly ? undefined : t("changePassword.menuItem")}
    />
  );
}

async function ChildBar() {
  const p = await requirePortal();
  if (!p.child) return null;
  const t = await getTranslations("portal");
  const bn = (await getLocale()) === "bn";
  const c = p.child;
  return (
    <div className="flex items-center gap-2 bg-muted/40 px-3 py-2 md:px-6" id="child-bar">
      <div className="min-w-0">
        <p className="truncate text-sm font-medium" id="child-name">{bn ? c.nameBn : c.nameEn}</p>
        <p className="truncate text-xs text-muted-foreground">
          {c.className ? t("classLine", { cls: bn ? c.className.bn : c.className.en, section: c.sectionName ?? "", roll: c.roll ?? 0 }) : t("noClass")}
        </p>
      </div>
      {p.children.length > 1 && (
        <Link href="/portal/switch" className="ml-auto inline-flex shrink-0 items-center gap-1 rounded-md border px-2 py-1 text-xs" id="to-switch">
          <ArrowLeftRight className="size-3.5" />
          {t("switch", { n: p.children.length })}
        </Link>
      )}
    </div>
  );
}

async function Tabs() {
  const p = await requirePortal();
  const t = await getTranslations("portal");
  const fees = await feesAllowed(p);
  const tabs = [
    { key: "home", href: "/portal", ready: true },
    ...(p.features.has("attendance") ? [{ key: "attendance", href: "/portal/attendance", ready: true }] : []),
    ...(p.features.has("exams") ? [{ key: "results", href: "/portal/results", ready: true }] : []),
    ...(fees ? [{ key: "fees", href: "/portal/fees", ready: true }] : []),
    { key: "notices", href: "/portal/notices", ready: true },
  ].map((x) => ({ ...x, label: t(`tabs.${x.key}`) }));
  return <PortalNav tabs={tabs} soon={t("soon")} />;
}
