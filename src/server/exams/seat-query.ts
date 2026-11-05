// The seat-plan form lives in the address (?classes=9,10&rooms=…&mix=1), so the page and its
// PDF read the same thing. No database here: the page and the PDF route both use it.
import { parseRooms } from "@/server/services/seat-plan";

type Params = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export function parseSeatQuery(p: Params) {
  const classIds = [...new Set((Array.isArray(p.classes) ? p.classes : one(p.classes).split(",")).map(Number).filter((n) => Number.isInteger(n) && n > 0))];
  const roomsText = one(p.rooms).slice(0, 4000);
  const asked = roomsText.trim() !== "" || classIds.length > 0;
  return { classIds, roomsText, mix: one(p.mix) === "1", asked, rooms: asked ? parseRooms(roomsText) : null };
}

/** The same query again, for the PDF link. */
export function seatQueryString(q: { classIds: readonly number[]; roomsText: string; mix: boolean }) {
  const s = new URLSearchParams({ classes: q.classIds.join(","), rooms: q.roomsText });
  if (q.mix) s.set("mix", "1");
  return s.toString();
}
