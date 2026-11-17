// Does a valid login cookie belong to the site being visited? (US-1.1, PRD §2) No database and no
// cookies here, so the rule has a unit test; getSession() (dal.ts) feeds it.
//   main site     only a cookie without a school (the super admin)
//   school site   only that school's own cookie, and only while the school is ACTIVE — a suspended
//                 or closed school logs everyone out; an unknown address logs nobody in
// The cookie itself is also bound to its exact host (no `domain`), so a browser never sends one
// school's cookie to another school's site; this check is the second wall.
export type VisitedSite = { kind: "root" } | { kind: "school"; school: { id: number; status: string } | null };

export function sessionFitsSite(sessionSchoolId: number | null, site: VisitedSite): boolean {
  if (site.kind === "root") return sessionSchoolId === null;
  return !!site.school && site.school.status === "ACTIVE" && sessionSchoolId === site.school.id;
}
