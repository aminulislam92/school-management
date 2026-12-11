// The people page's filter from the address (T23.3), shared by the page and the Excel list. No database.
import type { PeopleFilter } from "./people";

type Params = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
const id = (v: string) => (/^\d{1,9}$/.test(v) && Number(v) > 0 ? Number(v) : null);

export function parsePeopleQuery(p: Params): PeopleFilter {
  return { who: one(p.who) === "staff" ? "staff" : "students", classId: id(one(p.class)), sectionId: id(one(p.section)), pending: one(p.pending) === "1" };
}

export function peopleHref(f: PeopleFilter, base = "/admin/time-attendance/people") {
  const q = new URLSearchParams();
  if (f.who === "staff") q.set("who", "staff");
  if (f.who === "students" && f.classId) q.set("class", String(f.classId));
  if (f.who === "students" && f.sectionId) q.set("section", String(f.sectionId));
  if (f.pending) q.set("pending", "1");
  const s = q.toString();
  return s ? `${base}?${s}` : base;
}
