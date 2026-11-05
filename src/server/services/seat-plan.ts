// Business rule: the exam seat plan (US-7.6). Pure functions: no database, so every rule has
// a unit test.
//   rooms     typed one per line: "name, seats" (e.g. "১০১, ৪০" or "Hall-2,60"); Bangla digits ok
//   order     students in each class by section, then roll
//   fill      rooms in the order typed, seat 1, 2, 3 …
//   mix       with several classes, take one student from each class in turn (ষষ্ঠ, সপ্তম,
//             ষষ্ঠ, সপ্তম …) so neighbours are from different classes — the usual way to stop
//             copying. When one class runs out the rest continue in order.
//   too few seats → nobody is left out silently: the plan says how many seats are missing.
import { toEnglishDigits } from "@/lib/bangla";

export type Room = { name: string; seats: number };
export const MAX_ROOMS = 60;
export const MAX_SEATS = 500;

export function parseRooms(text: string): { ok: true; rooms: Room[] } | { ok: false; error: "empty" | "line" | "seats" | "duplicate" | "tooMany"; line?: number } {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length === 0) return { ok: false, error: "empty" };
  if (lines.length > MAX_ROOMS) return { ok: false, error: "tooMany" };
  const rooms: Room[] = [];
  for (const [i, l] of lines.entries()) {
    const m = /^(.+?)\s*[,،;|]\s*([0-9০-৯]+)$/.exec(l);
    if (!m) return { ok: false, error: "line", line: i + 1 };
    const name = m[1].trim().slice(0, 40);
    const seats = Number(toEnglishDigits(m[2]));
    if (!Number.isInteger(seats) || seats < 1 || seats > MAX_SEATS) return { ok: false, error: "seats", line: i + 1 };
    if (rooms.some((r) => r.name.toLowerCase() === name.toLowerCase())) return { ok: false, error: "duplicate", line: i + 1 };
    rooms.push({ name, seats });
  }
  return { ok: true, rooms };
}

export type SeatStudent = { id: number; classKey: number; section: string; roll: number };
export type Seat<S extends SeatStudent> = { room: string; seat: number; student: S };

export function seatPlan<S extends SeatStudent>(students: readonly S[], rooms: readonly Room[], mix: boolean, classOrder: readonly number[]) {
  const byClass = classOrder.map((c) =>
    students.filter((s) => s.classKey === c).sort((a, b) => a.section.localeCompare(b.section) || a.roll - b.roll),
  );
  const queue: S[] = [];
  if (mix) {
    for (let i = 0; byClass.some((q) => i < q.length); i++) for (const q of byClass) if (i < q.length) queue.push(q[i]);
  } else {
    for (const q of byClass) queue.push(...q);
  }
  const seats: Seat<S>[] = [];
  let next = 0;
  for (const room of rooms) {
    for (let n = 1; n <= room.seats && next < queue.length; n++) seats.push({ room: room.name, seat: n, student: queue[next++] });
  }
  const capacity = rooms.reduce((t, r) => t + r.seats, 0);
  return { seats, students: queue.length, capacity, short: Math.max(0, queue.length - capacity) };
}

/** For the door list: in this room, each class/section with its roll numbers ("১–২০, ২২"). */
export function rollRanges(rolls: readonly number[]): [number, number][] {
  const sorted = [...new Set(rolls)].sort((a, b) => a - b);
  const out: [number, number][] = [];
  for (const r of sorted) {
    const last = out.at(-1);
    if (last && r === last[1] + 1) last[1] = r;
    else out.push([r, r]);
  }
  return out;
}
