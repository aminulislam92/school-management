// The exam routine (T9.2). Pure: no database, so every rule has a test.
//   what      the exam subjects marked "in the routine" (T9.1), each on its date
//   time      a subject's own sitting, else the exam's usual one ("10:00"–"13:00", 24-hour)
//   grid      one row per date, one column per class; a two-paper subject is two papers
//   warnings  the same class sitting two subjects at once (times overlap; a missing time = all day),
//             a date on a weekly day off or a holiday, a date outside the exam's first/last day,
//             a subject still without a date, a sitting that ends before it starts
import { toEnglishDigits } from "@/lib/bangla";
import { isYmd } from "@/lib/dates";
import { isTime, overlaps } from "./routine";

export type RoutineSubject = {
  id: number; classId: number; subjectId: number; code: string; nameBn: string; nameEn: string;
  examDate: string | null; startTime: string | null; endTime: string | null; irregularOnly?: boolean;
  /** Who sits it, when not everyone: papers for different students on one day are not a clash. */
  who?: SubjectWho;
};
/** religion: a religion paper; groups: only these groups sit it; optional: a 4th subject (each student has one). */
export type SubjectWho = { religion?: string | null; groups?: readonly number[] | null; optional?: boolean };

/** Do two papers have no student in common (two religions, two groups, two 4th subjects)? */
export function differentStudents(a: SubjectWho | undefined, b: SubjectWho | undefined): boolean {
  if (!a || !b) return false;
  if (a.religion && b.religion && a.religion !== b.religion) return true;
  if (a.groups?.length && b.groups?.length && !a.groups.some((g) => b.groups!.includes(g))) return true;
  return !!(a.optional && b.optional);
}
export type RoutineItem = { id: number; subjectId: number; code: string; nameBn: string; nameEn: string; start: string | null; end: string | null; own: boolean; irregularOnly: boolean };
export type RoutineWarning =
  | { kind: "clash"; classId: number; date: string; codes: [string, string] }
  | { kind: "offDay"; classId: number; date: string; code: string }
  | { kind: "outside"; classId: number; date: string; code: string }
  | { kind: "undated"; classId: number; code: string }
  | { kind: "badTime"; classId: number; code: string };

export type Routine = {
  dates: { date: string; cells: Record<number, RoutineItem[]> }[];
  undated: Record<number, RoutineItem[]>;
  warnings: RoutineWarning[];
};

const byTime = (a: RoutineItem, b: RoutineItem) => (a.start ?? "99").localeCompare(b.start ?? "99") || a.code.localeCompare(b.code);

export function buildRoutine(
  exam: { startDate: string | null; endDate: string | null; startTime: string | null; endTime: string | null },
  classIds: readonly number[],
  subjects: readonly RoutineSubject[],
  off: ReadonlySet<string> | ReadonlyMap<string, unknown>,
): Routine {
  const warnings: RoutineWarning[] = [];
  const dated = new Map<string, Record<number, RoutineItem[]>>();
  const undated: Record<number, RoutineItem[]> = Object.fromEntries(classIds.map((c) => [c, []]));
  const whoOf = new Map<number, SubjectWho | undefined>();
  for (const s of subjects) {
    if (!classIds.includes(s.classId)) continue;
    const own = !!(s.startTime && s.endTime);
    const item: RoutineItem = {
      id: s.id, subjectId: s.subjectId, code: s.code, nameBn: s.nameBn, nameEn: s.nameEn,
      start: own ? s.startTime : exam.startTime, end: own ? s.endTime : exam.endTime, own, irregularOnly: !!s.irregularOnly,
    };
    whoOf.set(s.id, s.who);
    if (item.start && item.end && item.end <= item.start) warnings.push({ kind: "badTime", classId: s.classId, code: s.code });
    if (!s.examDate) {
      undated[s.classId].push(item);
      warnings.push({ kind: "undated", classId: s.classId, code: s.code });
      continue;
    }
    const row = dated.get(s.examDate) ?? Object.fromEntries(classIds.map((c) => [c, [] as RoutineItem[]]));
    row[s.classId].push(item);
    dated.set(s.examDate, row);
    if (off.has(s.examDate)) warnings.push({ kind: "offDay", classId: s.classId, date: s.examDate, code: s.code });
    if ((exam.startDate && s.examDate < exam.startDate) || (exam.endDate && s.examDate > exam.endDate)) warnings.push({ kind: "outside", classId: s.classId, date: s.examDate, code: s.code });
  }
  const dates = [...dated.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([date, cells]) => {
    for (const [classId, items] of Object.entries(cells)) {
      items.sort(byTime);
      // an irregular-only paper beside a regular one is not a clash: different students
      for (let i = 0; i < items.length; i++) {
        for (let j = i + 1; j < items.length; j++) {
          const a = items[i];
          const b = items[j];
          if (a.irregularOnly !== b.irregularOnly || differentStudents(whoOf.get(a.id), whoOf.get(b.id))) continue;
          const timed = a.start && a.end && b.start && b.end;
          if (!timed || overlaps({ start: a.start!, end: a.end! }, { start: b.start!, end: b.end! })) {
            warnings.push({ kind: "clash", classId: Number(classId), date, codes: [a.code, b.code] });
          }
        }
      }
    }
    return { date, cells };
  });
  for (const c of classIds) undated[c].sort((a, b) => a.code.localeCompare(b.code));
  return { dates, undated, warnings };
}

/** "10:30" (24-hour) as people read it: "সকাল ১০:৩০" / "10:30 am". */
export function clockLabel(hhmm: string, bn: boolean): string {
  const h = Number(hhmm.slice(0, 2));
  const m = hhmm.slice(3, 5);
  const h12 = h % 12 === 0 ? 12 : h % 12;
  if (!bn) return `${h12}:${m} ${h < 12 ? "am" : "pm"}`;
  const part = h < 4 ? "রাত" : h < 6 ? "ভোর" : h < 12 ? "সকাল" : h < 15 ? "দুপুর" : h < 18 ? "বিকাল" : h < 20 ? "সন্ধ্যা" : "রাত";
  return `${part} ${`${h12}:${m}`.replace(/\d/g, (d) => "০১২৩৪৫৬৭৮৯"[Number(d)])}`;
}

/** A start–end pair from a form: both empty → null; else both "HH:MM", ending after it starts. */
export function parseSitting(startRaw: string, endRaw: string): { ok: true; value: { start: string; end: string } | null } | { ok: false; error: "time" | "endBeforeStart" } {
  const start = toEnglishDigits(startRaw ?? "").trim();
  const end = toEnglishDigits(endRaw ?? "").trim();
  if (!start && !end) return { ok: true, value: null };
  if (!isTime(start) || !isTime(end)) return { ok: false, error: "time" };
  if (end <= start) return { ok: false, error: "endBeforeStart" };
  return { ok: true, value: { start, end } };
}

export type RoutineChange = { subjectId: number; date: string | null | "keep"; sitting: { start: string; end: string } | null | "keep" };

/**
 * The "one subject, every class" form: per subject `s:<id>:date`, `s:<id>:start`, `s:<id>:end`,
 * and `s:<id>:mixedDate` / `s:<id>:mixedTime` = "1" when the classes differ now. A blank date
 * clears it — unless the classes differ (then blank = keep each class's own). Blank times = the
 * exam's usual sitting — unless they differ (then keep).
 */
export function parseRoutineForm(f: Record<string, string>, subjectIds: readonly number[]): { ok: true; changes: RoutineChange[] } | { ok: false; errors: Record<number, string> } {
  const errors: Record<number, string> = {};
  const changes: RoutineChange[] = [];
  for (const id of subjectIds) {
    const k = (x: string) => f[`s:${id}:${x}`] ?? "";
    const date = k("date").trim();
    if (date && !isYmd(date)) {
      errors[id] = "date";
      continue;
    }
    const sit = parseSitting(k("start"), k("end"));
    if (!sit.ok) {
      errors[id] = sit.error;
      continue;
    }
    changes.push({
      subjectId: id,
      date: date || (k("mixedDate") === "1" ? "keep" : null),
      sitting: sit.value ?? (k("mixedTime") === "1" ? "keep" : null),
    });
  }
  return Object.keys(errors).length ? { ok: false, errors } : { ok: true, changes };
}
