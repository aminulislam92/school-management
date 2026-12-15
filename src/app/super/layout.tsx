import { Suspense } from "react";
import { getTranslations } from "next-intl/server";
import { ShieldCheck } from "lucide-react";
import { AppShell } from "@/components/shell/app-shell";
import { ManualHelpButton, ManualTourRunner } from "@/components/manual/manual-tools";
import { SUPER_NAV } from "./_nav/nav-items";
import { NO_INDEX } from "@/server/school/seo-text";
import { DemoAlerts } from "./_components/demo-alerts";

// The super admin panel is private: search engines must not list it (T19.1).
export const metadata = NO_INDEX;

// Super admin panel frame (main site only; proxy.ts blocks /super on school sites).
export default function SuperLayout({ children }: { children: React.ReactNode }) {
  return (
    <AppShell
      nav={SUPER_NAV}
      icon={<ShieldCheck className="size-5 shrink-0" />}
      Brand={SuperBrand}
      banner={
        <Suspense fallback={null}>
          <ManualTourRunner frame="super" />
        </Suspense>
      }
      tools={
        <>
          <Suspense fallback={null}>
            <DemoAlerts />
          </Suspense>
          <Suspense fallback={null}>
            <ManualHelpButton frame="super" />
          </Suspense>
        </>
      }
    >
      {children}
    </AppShell>
  );
}

async function SuperBrand({ className }: { className?: string }) {
  const t = await getTranslations("super");
  return <span className={className}>{t("brand")}</span>;
}
