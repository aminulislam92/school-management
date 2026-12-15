import { Suspense } from "react";
import { getLocale, getTranslations } from "next-intl/server";
import { Globe, School } from "lucide-react";
import { DemoBanner } from "@/components/demo/demo-banner";
import { ImpersonationBanner } from "@/components/impersonation/impersonation-banner";
import { NotificationBell } from "@/components/notifications/bell";
import { MobileScanner } from "@/components/scanner/mobile-scanner";
import { AppShell } from "@/components/shell/app-shell";
import { PanelSearch } from "@/components/shell/panel-search";
import { ManualHelpButton, ManualTourRunner } from "@/components/manual/manual-tools";
import { buttonVariants } from "@/components/ui/button";
import { getCurrentSchool } from "@/lib/tenant";
import { getCurrentUser } from "@/server/auth/dal";
import { can } from "@/server/auth/permissions";
import { NAV } from "./_nav/nav-items";
import { SubscriptionBanner } from "./_components/subscription-banner";
import { NO_INDEX } from "@/server/school/seo-text";

// The school panel is private: search engines must not list it (T19.1).
export const metadata = NO_INDEX;

// School panel frame. The shared shell is in src/components/shell/app-shell.tsx.
export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <AppShell
      nav={NAV}
      icon={<School className="size-5 shrink-0" />}
      Brand={SchoolName}
      banner={
        <>
          <Suspense fallback={null}>
            <DemoBanner />
          </Suspense>
          <Suspense fallback={null}>
            <ImpersonationBanner />
          </Suspense>
          <Suspense fallback={null}>
            <SubscriptionBanner />
          </Suspense>
          <Suspense fallback={null}>
            <ManualTourRunner />
          </Suspense>
        </>
      }
      tools={
        <>
          <PanelSearch />
          <Suspense fallback={null}>
            <ManualHelpButton />
          </Suspense>
          <Suspense fallback={null}>
            <SiteLink />
          </Suspense>
          <Suspense fallback={null}>
            <Scanner />
          </Suspense>
          <Suspense fallback={null}>
            <NotificationBell listHref="/admin/notifications" />
          </Suspense>
        </>
      }
    >
      {children}
    </AppShell>
  );
}

async function SchoolName({ className }: { className?: string }) {
  const school = await getCurrentSchool();
  if (!school) return null;
  const locale = await getLocale();
  return <span className={className}>{locale === "bn" ? school.nameBn : school.nameEn}</span>;
}

/** The school's own public website, in a new tab: the same address without /admin. The word only
 * from the tablet size up; on a phone the globe alone (the top bar is short there). */
async function SiteLink() {
  const t = await getTranslations("nav");
  return (
    <a href="/" target="_blank" rel="noopener" id="open-school-site" title={t("openSiteHint")}
      className={buttonVariants({ variant: "outline", size: "sm", className: "gap-1.5 max-sm:size-8 max-sm:px-0" })}>
      <Globe className="size-4" aria-hidden />
      <span className="max-sm:sr-only">{t("openSite")}</span>
    </a>
  );
}

/** The mobile scanner button, for staff who can look up students, and the library desk (T16.5). */
async function Scanner() {
  const user = await getCurrentUser();
  if (!user || user.mustChangePassword || !(can(user.roles, "student.read") || can(user.roles, "library.manage"))) return null;
  return <MobileScanner canFees={can(user.roles, "fee.collect")} />;
}
