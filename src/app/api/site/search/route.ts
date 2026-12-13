// GET /api/site/search?q=… on a school's website — the suggestions under the search box (site-search.tsx):
// the first 6 hits and how many there are in all. Public (only what the site shows anyone, site-search.ts);
// 60 a minute per address; a closed or unknown school gets nothing.
import { NextResponse } from "next/server";
import { getTranslations } from "next-intl/server";
import { getCurrentSchool } from "@/lib/tenant";
import { siteSearch } from "@/server/school/site-search";
import { searchTerms } from "@/server/school/site-search-rules";
import { searchAllowed } from "@/server/school/search-limit";

const NO_STORE = { "Cache-Control": "no-store" };

export async function GET(request: Request) {
  const school = await getCurrentSchool();
  if (!school || school.status !== "ACTIVE") return NextResponse.json({ hits: [], total: 0 }, { status: 404, headers: NO_STORE });
  const ip = (request.headers.get("x-real-ip") ?? request.headers.get("x-forwarded-for")?.split(",").at(-1) ?? "").trim() || "unknown";
  if (!searchAllowed(`${school.id}:${ip}`)) return NextResponse.json({ error: "tooMany" }, { status: 429, headers: NO_STORE });
  const terms = searchTerms(new URL(request.url).searchParams.get("q") ?? "");
  if (!terms) return NextResponse.json({ hits: [], total: 0 }, { headers: NO_STORE });
  const all = await siteSearch(school.id, terms, new Date(), 6);
  const t = await getTranslations("site.side.item");
  const hits = all.slice(0, 6).map((h) => ({ kind: h.kind, id: h.id, title: h.pageKey ? t(h.pageKey) : h.title, sub: h.sub ?? null, href: h.href }));
  return NextResponse.json({ hits, total: all.length, terms }, { headers: NO_STORE });
}
