// Development only (npm run demo:exams): which day each paper of a demo exam falls on. Pure.
// One class at a time, in the order of the class's academic setup; every religion paper of a
// class on one day (as schools do: each student sits their own religion's); one paper a school
// day, skipping weekly days off and holidays. Classes whose setups start alike (Bangla, English,
// Mathematics…) therefore share most days.
import { addDays } from "@/lib/dates";

export type DemoPaper = { id: number; classId: number; code: string; order: number; religion: boolean };

/** The school days from `start` on (at most `limit`, so a bad off-day list can't loop for ever). */
export function schoolDays(start: string, count: number, isOff: (ymd: string) => boolean, limit = 400): string[] {
  const out: string[] = [];
  for (let d = start, i = 0; out.length < count && i < limit; d = addDays(d, 1), i++) if (!isOff(d)) out.push(d);
  return out;
}

/** Exam subject id → its date; and the last date used. */
export function planExamDates(papers: readonly DemoPaper[], start: string, isOff: (ymd: string) => boolean): { dates: Map<number, string>; last: string | null } {
  const dates = new Map<number, string>();
  let last: string | null = null;
  const byClass = new Map<number, DemoPaper[]>();
  for (const p of papers) byClass.set(p.classId, [...(byClass.get(p.classId) ?? []), p]);
  for (const list of byClass.values()) {
    const sorted = [...list].sort((a, b) => a.order - b.order || a.code.localeCompare(b.code));
    const slots: DemoPaper[][] = [];
    let religionSlot: DemoPaper[] | null = null;
    for (const p of sorted) {
      if (p.religion) {
        if (!religionSlot) slots.push((religionSlot = []));
        religionSlot.push(p);
      } else slots.push([p]);
    }
    const days = schoolDays(start, slots.length, isOff);
    slots.forEach((slot, i) => {
      const d = days[i];
      if (!d) return;
      for (const p of slot) dates.set(p.id, d);
      if (!last || d > last) last = d;
    });
  }
  return { dates, last };
}
