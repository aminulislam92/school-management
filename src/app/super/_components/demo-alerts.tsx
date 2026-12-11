// The super admin's bell (T22.6): demo resets that failed and weren't seen yet. Each one opens the
// demo school's page, where "Seen" takes it off. Nothing failed: no bell at all.
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Bell } from "lucide-react";
import { failedDemoResets } from "@/server/demo/demo-schedule-status";
import { getCurrentUser } from "@/server/auth/dal";

export async function DemoAlerts() {
  const user = await getCurrentUser();
  if (!user?.roles.includes("SUPER_ADMIN")) return null;
  const failed = await failedDemoResets();
  if (!failed.length) return null;
  const t = await getTranslations("demoSchedule");
  return (
    <details className="relative" id="demo-alerts">
      <summary className="relative flex size-9 cursor-pointer list-none items-center justify-center rounded-md hover:bg-muted" aria-label={t("bell", { n: failed.length })}>
        <Bell className="size-5" />
        <span className="absolute -right-0.5 -top-0.5 grid min-w-4 place-items-center rounded-full bg-destructive px-1 text-[10px] font-semibold text-white">{failed.length}</span>
      </summary>
      <ul className="absolute right-0 z-20 mt-1 w-72 divide-y rounded-md border bg-background p-1 text-sm shadow-md">
        {failed.map((f) => (
          <li key={f.schoolId}>
            <Link href={`/super/schools/${f.schoolId}#demo-schedule`} className="block rounded px-2 py-1.5 hover:bg-muted">
              {t("bellItem", { school: f.school.nameBn })}
            </Link>
          </li>
        ))}
      </ul>
    </details>
  );
}
