// Business rule: the admission test's rooms and subjects (T10.7). Pure functions, no database.
//   rooms     typed like the school's seat plan, one per line: "name, seats" (parseRooms)
//   seating   children sit by test roll, room after room in the order typed, seat 1, 2, 3 …;
//             every roll keeps its place (a child who stopped sitting leaves an empty seat), so
//             a card printed earlier stays right while the rooms don't change
//   subjects  one per line: "name, full marks" ("বাংলা, ৩০"); none = the office types the total only
//   marks     with subjects: every subject or none (absent / not yet), each 0 … its full marks,
//             two decimals at most; the total is their sum, worked in paisa-like hundredths
import { toEnglishDigits } from "@/lib/bangla";
import type { Room } from "./seat-plan";

export type ExamSubject = { name: string; full: number };
export const MAX_EXAM_SUBJECTS = 10;
export const MAX_EXAM_TOTAL = 999; // examMarks is Decimal(6,2) and the old total box took 0 … 999.99

const isRoom = (r: unknown): r is Room =>
  !!r && typeof r === "object" && typeof (r as Room).name === "string" && Number.isInteger((r as Room).seats) && (r as Room).seats > 0;

/** The stored rooms (bad rows dropped); [] = no seat plan. */
export function readRooms(json: unknown): Room[] {
  return Array.isArray(json) ? json.filter(isRoom).map((r) => ({ name: r.name, seats: r.seats })) : [];
}

export const roomsText = (rooms: readonly Room[]) => rooms.map((r) => `${r.name}, ${r.seats}`).join("\n");
export const capacity = (rooms: readonly Room[]) => rooms.reduce((n, r) => n + r.seats, 0);

export type Place = { room: string; seat: number };

/**
 * Where each roll sits: rolls in order, rooms filled in turn. `short` = rolls with no seat
 * (the rooms are too few); those rolls are missing from the map.
 */
export function placeRolls(rolls: readonly number[], rooms: readonly Room[]): { places: Map<number, Place>; short: number } {
  const places = new Map<number, Place>();
  const sorted = [...new Set(rolls)].sort((a, b) => a - b);
  let i = 0;
  for (const r of rooms) {
    for (let seat = 1; seat <= r.seats && i < sorted.length; seat++, i++) places.set(sorted[i], { room: r.name, seat });
  }
  return { places, short: sorted.length - i };
}

type SubjectsError = "line" | "full" | "duplicate" | "tooMany" | "total";

/** "বাংলা, ৩০" lines → the subjects; empty text = total only ([]). */
export function parseExamSubjects(text: string): { ok: true; subjects: ExamSubject[] } | { ok: false; error: SubjectsError; line?: number } {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length > MAX_EXAM_SUBJECTS) return { ok: false, error: "tooMany" };
  const subjects: ExamSubject[] = [];
  for (const [i, l] of lines.entries()) {
    const m = /^(.+?)\s*[,،;|]\s*([0-9০-৯]+)$/.exec(l);
    if (!m) return { ok: false, error: "line", line: i + 1 };
    const name = m[1].trim().slice(0, 40);
    const full = Number(toEnglishDigits(m[2]));
    if (!Number.isInteger(full) || full < 1 || full > MAX_EXAM_TOTAL) return { ok: false, error: "full", line: i + 1 };
    if (subjects.some((s) => s.name.toLowerCase() === name.toLowerCase())) return { ok: false, error: "duplicate", line: i + 1 };
    subjects.push({ name, full });
  }
  if (subjects.reduce((n, s) => n + s.full, 0) > MAX_EXAM_TOTAL) return { ok: false, error: "total" };
  return { ok: true, subjects };
}

const isSubject = (s: unknown): s is ExamSubject =>
  !!s && typeof s === "object" && typeof (s as ExamSubject).name === "string" && Number.isInteger((s as ExamSubject).full) && (s as ExamSubject).full > 0;

export function readExamSubjects(json: unknown): ExamSubject[] {
  return Array.isArray(json) ? json.filter(isSubject).map((s) => ({ name: s.name, full: s.full })) : [];
}

export const subjectsText = (subjects: readonly ExamSubject[]) => subjects.map((s) => `${s.name}, ${s.full}`).join("\n");
export const fullMarks = (subjects: readonly ExamSubject[]) => subjects.reduce((n, s) => n + s.full, 0);

/** "40" / "৩৯.৫" → hundredths (3950), or null when it isn't a mark. */
export function hundredths(text: string): number | null {
  const t = toEnglishDigits(text.trim());
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(t)) return null;
  const [whole, frac = ""] = t.split(".");
  return Number(whole) * 100 + Number(frac.padEnd(2, "0"));
}
const asText = (h: number) => `${Math.floor(h / 100)}.${String(h % 100).padStart(2, "0")}`;

/**
 * One child's marks by subject (in the subjects' order) → the stored marks and their total.
 * All empty = none yet (null). Errors name the subject's index.
 */
export function subjectTotal(
  subjects: readonly ExamSubject[],
  typed: readonly string[],
): { ok: true; total: string | null; marks: Record<string, string> | null } | { ok: false; error: "marks" | "over" | "incomplete"; index: number } {
  const texts = subjects.map((_, i) => (typed[i] ?? "").trim());
  if (texts.every((t) => t === "")) return { ok: true, total: null, marks: null };
  let sum = 0;
  const marks: Record<string, string> = {};
  for (const [i, s] of subjects.entries()) {
    if (texts[i] === "") return { ok: false, error: "incomplete", index: i };
    const h = hundredths(texts[i]);
    if (h === null) return { ok: false, error: "marks", index: i };
    if (h > s.full * 100) return { ok: false, error: "over", index: i };
    sum += h;
    marks[s.name] = asText(h);
  }
  return { ok: true, total: asText(sum), marks };
}

/** The stored marks of a child, in the subjects' order ("" where none). */
export function marksInOrder(subjects: readonly ExamSubject[], json: unknown): string[] {
  const m = json && typeof json === "object" && !Array.isArray(json) ? (json as Record<string, unknown>) : {};
  return subjects.map((s) => (typeof m[s.name] === "string" ? String(Number(m[s.name])) : ""));
}
