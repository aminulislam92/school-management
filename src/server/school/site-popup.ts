// The pop-up a visitor of the school's website sees (T20.2). The school's switched-on pop-ups are
// cached per school (every public page asks; the school's id is the cache key and the data is
// public), tagged so saving one clears it (updateTag in popups-actions.ts, revalidateTag after a
// picture upload). Which one shows is decided per request, by the time now (activePopup).
import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { forSchool } from "@/server/db/school-db";
import { fileUrl } from "@/server/storage";
import { activePopup } from "./popup-rules";

export const popupTag = (schoolId: number) => `site-popups-${schoolId}`;

/** The school's switched-on pop-ups in its order (dates included: the time decides later). */
export async function livePopups(schoolId: number) {
  "use cache";
  cacheLife("hours");
  cacheTag(popupTag(schoolId));
  return forSchool(schoolId).sitePopup.findMany({
    where: { isActive: true },
    orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
    select: { id: true, title: true, body: true, imageUrl: true, linkLabel: true, linkUrl: true, startsAt: true, endsAt: true, isActive: true, autoCloseSec: true, everyPage: true, updatedAt: true },
  });
}

/** The one to show on this page now (the home page, or a page every-page pop-ups appear on), ready for the browser. */
export async function popupForPage(schoolId: number, onHome: boolean, now: Date) {
  const p = activePopup(await livePopups(schoolId), now, onHome);
  if (!p) return null;
  return {
    key: `${p.id}-${new Date(p.updatedAt).getTime()}`,
    view: { title: p.title, body: p.body, image: fileUrl(p.imageUrl), linkLabel: p.linkLabel, linkUrl: p.linkUrl, autoCloseSec: p.autoCloseSec },
  };
}
