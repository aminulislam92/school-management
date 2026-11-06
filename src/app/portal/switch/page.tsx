// /portal/switch — a guardian with more than one child picks whose page to see (T5.13).
import { Suspense } from "react";
import { getLocale, getTranslations } from "next-intl/server";
import { Check } from "lucide-react";
import { cn } from "cn";
import { Skeleton } from "@/components/ui/skeleton";
import { requirePortal } from "@/server/portal/children";
import { switchChildAction } from "@/server/portal/portal-actions";
import { NoChild } from "../_components/no-child";

export default function SwitchPage() {
  return (
    <Suspense fallback={<Skeleton className="h-48 w-full" />}>
      <Switch />
    </Suspense>
  );
}

async function Switch() {
  const p = await requirePortal();
  if (!p.child) return <NoChild />;
  const t = await getTranslations("portal");
  const bn = (await getLocale()) === "bn";
  return (
    <div className="space-y-3">
      <h1 className="text-xl font-semibold">{t("switchTitle")}</h1>
      <ul className="space-y-2" id="children">
        {p.children.map((c) => {
          const on = c.studentId === p.child!.studentId;
          return (
            <li key={c.studentId}>
              <form action={switchChildAction.bind(null, c.studentId)}>
                <button type="submit" className={cn("flex w-full items-center gap-3 rounded-lg border p-3 text-left", on ? "border-primary bg-primary/5" : "hover:bg-muted")} data-student={c.studentId}>
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium">{bn ? c.nameBn : c.nameEn}</span>
                    <span className="block text-sm text-muted-foreground">
                      {c.className ? t("classLine", { cls: bn ? c.className.bn : c.className.en, section: c.sectionName ?? "", roll: c.roll ?? 0 }) : t("noClass")}
                    </span>
                  </span>
                  {on && <Check className="size-5 text-primary" aria-label={t("shown")} />}
                </button>
              </form>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
