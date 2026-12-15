// GET /api/admin/search?q=… — the school panel's search box (Ctrl+K, panel-search.tsx). Logged-in
// school users only; each kind by its own permission, a teacher's students by their own classes
// (panel-search.ts). Reading only, so it works in a view-only school too. Never cached.
import { NextResponse } from "next/server";
import { getFormatter, getTranslations } from "next-intl/server";
import { getCurrentUser } from "@/server/auth/dal";
import { panelSearch, type PanelWords } from "@/server/search/panel-search";
import { searchTerms } from "@/server/school/site-search-rules";

const NO_STORE = { "Cache-Control": "no-store" };

export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user || user.mustChangePassword || user.schoolId === null) return NextResponse.json({ error: "login" }, { status: 401, headers: NO_STORE });
  const q = new URL(request.url).searchParams.get("q") ?? "";
  const terms = searchTerms(q);
  if (!terms) return NextResponse.json({ hits: [], terms: [] }, { headers: NO_STORE });
  const [bn, en, nav, inner, manual, format] = await Promise.all([
    getTranslations({ locale: "bn", namespace: "nav" }),
    getTranslations({ locale: "en", namespace: "nav" }),
    getTranslations("nav"),
    getTranslations("panelSearch.pages"),
    getTranslations("manual.books"),
    getFormatter(),
  ]);
  const item = (key: string) => `items.${key}` as Parameters<typeof nav>[0];
  const words: PanelWords = {
    navNames: (key) => [bn(item(key)), en(item(key))], // a menu page by its name in either language
    navTitle: (key) => nav(item(key)),
    innerTitle: (key) => inner(key as Parameters<typeof inner>[0]),
    num: (n) => format.number(n),
    money: (m) => `৳${format.number(Number(m), { maximumFractionDigits: 2 })}`,
    bookName: (b) => manual(`${b}.name` as Parameters<typeof manual>[0]),
  };
  const hits = await panelSearch({ id: user.id, schoolId: user.schoolId, roles: user.roles }, q, words);
  return NextResponse.json({ hits, terms }, { headers: NO_STORE });
}
