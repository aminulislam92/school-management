import { Suspense } from "react";
import { getLocale } from "next-intl/server";
import { School } from "lucide-react";
import { DemoBanner } from "@/components/demo/demo-banner";
import { ImpersonationBanner } from "@/components/impersonation/impersonation-banner";
import { NotificationBell } from "@/components/notifications/bell";
import { MobileScanner } from "@/components/scanner/mobile-scanner";
import { AppShell } from "@/components/shell/app-shell";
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
        </>
      }
      tools={
        <>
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

/** The mobile scanner button, for staff who can look up students, and the library desk (T16.5). */
async function Scanner() {
  const user = await getCurrentUser();
  if (!user || user.mustChangePassword || !(can(user.roles, "student.read") || can(user.roles, "library.manage"))) return null;
  return <MobileScanner canFees={can(user.roles, "fee.collect")} />;
}
