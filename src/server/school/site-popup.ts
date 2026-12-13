// The pop-ups a visitor of the school's website sees (T20.2), one after another. The school's switched-on pop-ups are
// cached per school (every public page asks; the school's id is the cache key and the data is
// public), tagged so saving one clears it (updateTag in popups-actions.ts, revalidateTag after a
// picture upload). Which ones show is decided per request, by the time now (activePopups).
import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { forSchool } from "@/server/db/school-db";
import { fileUrl } from "@/server/storage";
import { activePopups, popupHasContent } from "./popup-rules";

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

/** The ones to show on this page now, in order (the home page: all; other pages: the every-page ones), ready for the browser. */
export async function popupsForPage(schoolId: number, onHome: boolean, now: Date) {
  const rows = activePopups(await livePopups(schoolId), now, onHome).filter(popupHasContent);
  if (!rows.length) return null;
  return {
    key: rows.map((p) => `${p.id}-${new Date(p.updatedAt).getTime()}`).join("."), // a change to any shows them again
    views: rows.map((p) => ({ title: p.title, body: p.body, image: fileUrl(p.imageUrl), linkLabel: p.linkLabel, linkUrl: p.linkUrl, autoCloseSec: p.autoCloseSec })),
  };
}
