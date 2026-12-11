// A staff member's month from the machines (T23.7). Pure: no database.
// Minutes late / left early and hours worked are added up over the month's days; half days are
// counted; "N late days = 1 absent" comes from the month grid (lateAbsentDays).

export type MonthDay = { lateMinutes: number; earlyMinutes: number; workedMinutes: number | null; halfDay: boolean };
export type MonthMinutes = { lateMinutes: number; earlyMinutes: number; workedMinutes: number; halfDays: number; workedDays: number };

export function monthMinutes(days: readonly MonthDay[]): MonthMinutes {
  const out: MonthMinutes = { lateMinutes: 0, earlyMinutes: 0, workedMinutes: 0, halfDays: 0, workedDays: 0 };
  for (const d of days) {
    out.lateMinutes += d.lateMinutes;
    out.earlyMinutes += d.earlyMinutes;
    if (d.workedMinutes !== null) {
      out.workedMinutes += d.workedMinutes;
      out.workedDays++;
    }
    if (d.halfDay) out.halfDays++;
  }
  return out;
}

/** 315 → "5:15" (hours:minutes), for tables and Excel. */
export const hoursText = (minutes: number) => `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, "0")}`;
