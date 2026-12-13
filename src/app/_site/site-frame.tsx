// The frame of an inner public page (T6.9): the school's header, a white page in its colours,
// the footer. The home page draws its own (school-home.tsx).
import { siteFrame } from "@/server/school/website";
import { SiteFooter, SiteHeader, themeStyle } from "./site-chrome";
import { SideAlpona } from "./alpona";
import type { SiteNavKey } from "./site-nav";

export async function SiteFrame({ schoolId, children, id, active, wide }: { schoolId: number; children: React.ReactNode; id?: string; active?: SiteNavKey; wide?: boolean }) {
  const { school, theme } = await siteFrame(schoolId);
  return (
    <div className="isolate flex min-h-screen flex-col bg-white text-[#17212B]" style={themeStyle(theme)}>
      <SideAlpona />
      {/* no wrapper: the menu inside it sticks to the top only when it sits straight in this column */}
      <SiteHeader school={school} schoolId={schoolId} active={active} />
      <main className={`mx-auto w-full ${wide ? "site-wide" : "max-w-4xl"} flex-1 px-4 py-10 print:max-w-none print:p-0`} id={id}>{children}</main>
      <div className="print:hidden"><SiteFooter school={school} schoolId={schoolId} /></div>
    </div>
  );
}
