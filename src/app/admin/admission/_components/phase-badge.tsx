import { getTranslations } from "next-intl/server";
import { Badge } from "@/components/ui/badge";
import type { CircularPhase } from "@/server/admission/admission-schema";

const STYLE: Record<CircularPhase, string> = {
  draft: "",
  upcoming: "border-sky-500/40 text-sky-700 dark:text-sky-400",
  open: "border-emerald-600/50 bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300",
  closed: "text-muted-foreground",
};

export async function PhaseBadge({ phase }: { phase: CircularPhase }) {
  const t = await getTranslations("onlineAdmission.phases");
  return <Badge variant="outline" className={STYLE[phase]} data-phase={phase}>{t(phase)}</Badge>;
}
