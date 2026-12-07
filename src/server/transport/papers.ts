// Vehicles' papers (T17.5): which papers of the school's vehicles in use have ended or end within
// PAPER_WARN_DAYS (the dashboard card), and the daily bell for those who run transport
// (/api/cron/transport-papers): once when a paper comes within 30 days, once more when it ends —
// per paper and last day (a renewed paper starts over). Only schools whose plan has transport.
import "server-only";
import { ymdOf } from "@/lib/dates";
import { db } from "@/lib/db";
import { forSchool, type SchoolDb } from "@/server/db/school-db";
import { notify } from "@/server/notifications/notify";
import { schoolFeaturesAt } from "@/server/school/plan-access";
import { type PaperWarning, papersToWarn } from "./transport-schema";

const day = (d: Date | null) => (d ? ymdOf(d) : null);

/** Papers to look at now, vehicle by vehicle (the soonest first). */
export async function papersDue(sdb: SchoolDb, today: string) {
  const vehicles = await sdb.vehicle.findMany({ where: { isActive: true }, orderBy: { number: "asc" }, select: { id: true, number: true, fitnessUntil: true, taxTokenUntil: true, routePermitUntil: true, insuranceUntil: true } });
  const out: (PaperWarning & { vehicleId: number; number: string })[] = [];
  for (const v of vehicles) {
    for (const w of papersToWarn({ fitnessUntil: day(v.fitnessUntil), taxTokenUntil: day(v.taxTokenUntil), routePermitUntil: day(v.routePermitUntil), insuranceUntil: day(v.insuranceUntil) }, today)) out.push({ ...w, vehicleId: v.id, number: v.number });
  }
  return out.sort((a, b) => a.until.localeCompare(b.until));
}

/** `only`: these schools (the tests); otherwise every active school. */
export async function runTransportPaperNotices(today: string, now = new Date(), only?: readonly number[]) {
  const schools = await db.school.findMany({ where: { status: "ACTIVE", ...(only ? { id: { in: [...only] } } : {}) }, select: { id: true, code: true } });
  const report: { school: string; papers: number; told: number }[] = [];
  for (const s of schools) {
    if (!(await schoolFeaturesAt(s.id, now)).has("transport")) continue;
    const sdb = forSchool(s.id);
    const due = await papersDue(sdb, today);
    let told = 0;
    for (const w of due) {
      told += await notify(sdb, {
        schoolId: s.id, to: { permission: "transport.manage" }, kind: "transport.papers",
        params: { number: w.number, paper: w.paper, state: w.state, days: Math.max(0, w.days) },
        link: `/admin/transport/vehicles/${w.vehicleId}`, refKey: `papers:${w.vehicleId}:${w.paper}:${w.until}:${w.state}`, at: now,
      });
    }
    if (due.length) report.push({ school: s.code, papers: due.length, told });
  }
  return { schools: report };
}
