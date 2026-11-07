import { getTranslations } from "next-intl/server";
import type { SeatPhase } from "@/server/admission/admission-schema";

const STYLE: Record<SeatPhase, string> = {
  draft: "border-[#C3CAD1] text-[#56616D]",
  upcoming: "border-[var(--site-main)] text-[var(--site-main)]",
  open: "border-[var(--site-main)] bg-[var(--site-main)] text-white",
  closed: "border-[#C3CAD1] bg-[#F1F3F5] text-[#56616D]",
  stopped: "border-[#C3CAD1] bg-[#F1F3F5] text-[#56616D]",
};

/** "আবেদন চলছে" / "শীঘ্রই শুরু" / "আবেদন শেষ" on the public site. */
export async function PhaseTag({ phase }: { phase: SeatPhase }) {
  const t = await getTranslations("apply.phases");
  return <span className={`inline-block border px-2 py-0.5 text-xs font-semibold ${STYLE[phase]}`} data-phase={phase}>{t(phase)}</span>;
}
