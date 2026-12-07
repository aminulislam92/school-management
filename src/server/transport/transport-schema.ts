// Transport (T17.1), no database: the vehicle and route forms, the stops list, the papers' state.
// The forms and the tests import it (no `server-only`).
import { toEnglishDigits, normalizeBdPhone } from "@/lib/bangla";
import { addDays } from "@/lib/dates";

export const VEHICLE_KINDS = ["BUS", "MINIBUS", "MICROBUS", "VAN", "OTHER"] as const;
export type VehicleKind = (typeof VEHICLE_KINDS)[number];
/** A vehicle's papers, each with its last valid day. */
export const VEHICLE_PAPERS = ["fitnessUntil", "taxTokenUntil", "routePermitUntil", "insuranceUntil"] as const;
export type VehiclePaper = (typeof VEHICLE_PAPERS)[number];
/** A paper ending within this many days is shown as "soon". */
export const PAPER_WARN_DAYS = 30;
export const MAX_SEATS = 100;
export const MAX_STOPS = 60;

export type VehicleInput = {
  number: string; kind: VehicleKind; seats: number;
  driverName: string | null; driverPhone: string | null; helperName: string | null; helperPhone: string | null;
  fitnessUntil: string | null; taxTokenUntil: string | null; routePermitUntil: string | null; insuranceUntil: string | null;
  notes: string | null;
};
export type VehicleField = keyof VehicleInput;

export type StopInput = { name: string; morningTime: string | null; afternoonTime: string | null };
export type RouteInput = { name: string; vehicleId: number | null; morningStart: string | null; afternoonStart: string | null; notes: string | null; stops: StopInput[] };
export type RouteField = Exclude<keyof RouteInput, "stops"> | "stops";

const clean = (raw: string | null | undefined) => (raw ?? "").replace(/\s+/g, " ").trim();
/** Text up to `max` characters; empty → null; too long → undefined. */
const opt = (raw: string | null | undefined, max: number): string | null | undefined => {
  const v = clean(raw);
  if ([...v].length > max) return undefined;
  return v || null;
};
const YMD = /^\d{4}-\d{2}-\d{2}$/;
const realYmd = (s: string) => YMD.test(s) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;

/** "7:5", "০৭:০৫", "07.05" → "07:05"; empty → null; anything else → undefined. 24-hour clock. */
export function parseHm(raw: string | null | undefined): string | null | undefined {
  const v = toEnglishDigits(clean(raw)).replace(".", ":");
  if (!v) return null;
  const m = /^(\d{1,2}):(\d{1,2})$/.exec(v);
  if (!m) return undefined;
  const [h, mi] = [Number(m[1]), Number(m[2])];
  return h < 24 && mi < 60 ? `${String(h).padStart(2, "0")}:${String(mi).padStart(2, "0")}` : undefined;
}

export function parseVehicle(get: (k: VehicleField) => string | null): { ok: true; value: VehicleInput } | { ok: false; error: VehicleField } {
  const number = opt(get("number"), 40);
  if (!number || [...number].length < 2) return { ok: false, error: "number" };
  const kind = get("kind") as VehicleKind;
  if (!VEHICLE_KINDS.includes(kind)) return { ok: false, error: "kind" };
  const seatsRaw = toEnglishDigits(clean(get("seats")));
  const seats = Number(seatsRaw);
  if (!/^\d{1,3}$/.test(seatsRaw) || seats < 1 || seats > MAX_SEATS) return { ok: false, error: "seats" };
  const out: Partial<VehicleInput> = { number, kind, seats };
  for (const k of ["driverName", "helperName"] as const) {
    const v = opt(get(k), 100);
    if (v === undefined) return { ok: false, error: k };
    out[k] = v;
  }
  for (const k of ["driverPhone", "helperPhone"] as const) {
    const raw = clean(get(k));
    const v = raw ? normalizeBdPhone(raw) : null;
    if (raw && !v) return { ok: false, error: k };
    out[k] = v;
  }
  for (const k of VEHICLE_PAPERS) {
    const v = clean(get(k));
    if (v && !realYmd(v)) return { ok: false, error: k };
    out[k] = v || null;
  }
  const notes = opt(get("notes"), 300);
  if (notes === undefined) return { ok: false, error: "notes" };
  return { ok: true, value: { ...(out as VehicleInput), notes } };
}

/**
 * The stops, one a line, in order: "name, morning time, afternoon time" (times optional; a comma,
 * a "|" or a tab between). Empty lines are skipped. Errors say the line: "stops:3".
 */
export function parseStops(text: string): { ok: true; value: StopInput[] } | { ok: false; error: string } {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length > MAX_STOPS) return { ok: false, error: `tooManyStops:${MAX_STOPS}` };
  const out: StopInput[] = [];
  const seen = new Set<string>();
  for (const [i, line] of lines.entries()) {
    const [nameRaw, m, a, ...rest] = line.split(/[,|\t]/).map((x) => x.trim());
    const name = opt(nameRaw, 80);
    const morningTime = parseHm(m);
    const afternoonTime = parseHm(a);
    if (!name || rest.some(Boolean) || morningTime === undefined || afternoonTime === undefined) return { ok: false, error: `stops:${i + 1}` };
    const key = name.toLocaleLowerCase();
    if (seen.has(key)) return { ok: false, error: `stopTwice:${i + 1}` };
    seen.add(key);
    out.push({ name, morningTime, afternoonTime });
  }
  return { ok: true, value: out };
}

/** The stops back as the form's text. */
export const stopsText = (stops: readonly StopInput[]) => stops.map((s) => [s.name, s.morningTime ?? "", s.afternoonTime ?? ""].join(", ").replace(/(, )+$/, "")).join("\n");

export function parseRoute(get: (k: RouteField) => string | null): { ok: true; value: RouteInput } | { ok: false; error: string } {
  const name = opt(get("name"), 80);
  if (!name || [...name].length < 2) return { ok: false, error: "name" };
  const vRaw = clean(get("vehicleId"));
  const vehicleId = vRaw ? Number(vRaw) : null;
  if (vehicleId !== null && !(Number.isInteger(vehicleId) && vehicleId > 0)) return { ok: false, error: "vehicleId" };
  const morningStart = parseHm(get("morningStart"));
  if (morningStart === undefined) return { ok: false, error: "morningStart" };
  const afternoonStart = parseHm(get("afternoonStart"));
  if (afternoonStart === undefined) return { ok: false, error: "afternoonStart" };
  const notes = opt(get("notes"), 300);
  if (notes === undefined) return { ok: false, error: "notes" };
  const stops = parseStops(get("stops") ?? "");
  if (!stops.ok) return stops;
  return { ok: true, value: { name, vehicleId, morningStart, afternoonStart, notes, stops: stops.value } };
}

/** A paper today: none given, valid, ending within PAPER_WARN_DAYS, or ended. */
export function paperState(until: string | null, today: string): "none" | "ok" | "soon" | "expired" {
  if (!until) return "none";
  if (until < today) return "expired";
  return until <= addDays(today, PAPER_WARN_DAYS) ? "soon" : "ok";
}

/** The vehicle's worst paper (for the list's badge). */
export function worstPaper(v: Record<VehiclePaper, string | null>, today: string): "none" | "ok" | "soon" | "expired" {
  const states = VEHICLE_PAPERS.map((k) => paperState(v[k], today));
  return states.includes("expired") ? "expired" : states.includes("soon") ? "soon" : states.includes("ok") ? "ok" : "none";
}

// ── T17.2 riders ─────────────────────────────────────────────────────────

export type AssignInput = { studentCode: string; stopId: number; startedOn: string };
export type AssignField = keyof AssignInput;

/** The "add a rider" form: a Student ID (Bangla digits too), a stop of the route, the first day. */
export function parseAssign(get: (k: AssignField) => string | null): { ok: true; value: AssignInput } | { ok: false; error: AssignField } {
  const studentCode = toEnglishDigits(clean(get("studentCode")));
  if (!studentCode || studentCode.length > 30) return { ok: false, error: "studentCode" };
  const stopId = Number(clean(get("stopId")));
  if (!Number.isInteger(stopId) || stopId <= 0) return { ok: false, error: "stopId" };
  const startedOn = clean(get("startedOn"));
  if (!realYmd(startedOn)) return { ok: false, error: "startedOn" };
  return { ok: true, value: { studentCode, stopId, startedOn } };
}

/** The day a ride ends: a real date, not before it started. */
export function endDayError(endedOn: string, startedOn: string): "endedOn" | null {
  return realYmd(endedOn) && endedOn >= startedOn ? null : "endedOn";
}

/** Seats left on a route: its vehicle's seats less the riders (no vehicle: none). */
export const seatsLeft = (seats: number | null, riders: number) => (seats === null ? 0 : Math.max(0, seats - riders));

// ── T17.4 messages to a route's families ─────────────────────────────────

export const NOTICE_MAX = 300;

/** The message form: the text (2–300), the whole route or one stop, and SMS too or not. */
export function parseRouteNotice(get: (k: "body" | "stopId" | "sms") => string | null): { ok: true; value: { body: string; stopId: number | null; sms: boolean } } | { ok: false; error: "body" | "stopId" } {
  const body = (get("body") ?? "").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
  if ([...body].length < 2 || [...body].length > NOTICE_MAX) return { ok: false, error: "body" };
  const raw = clean(get("stopId"));
  const stopId = raw ? Number(raw) : null;
  if (stopId !== null && !(Number.isInteger(stopId) && stopId > 0)) return { ok: false, error: "stopId" };
  return { ok: true, value: { body, stopId, sms: get("sms") === "on" } };
}

// ── T17.5 papers' warning ────────────────────────────────────────────────

export type PaperWarning = { paper: VehiclePaper; until: string; state: "soon" | "expired"; days: number };

/** A vehicle's papers ended or ending within PAPER_WARN_DAYS, the soonest first; `days`: days left (0 today, negative after). */
export function papersToWarn(v: Record<VehiclePaper, string | null>, today: string): PaperWarning[] {
  const out: PaperWarning[] = [];
  for (const paper of VEHICLE_PAPERS) {
    const until = v[paper];
    const state = paperState(until, today);
    if (until && (state === "soon" || state === "expired")) {
      const days = Math.round((new Date(`${until}T00:00:00Z`).getTime() - new Date(`${today}T00:00:00Z`).getTime()) / 86_400_000);
      out.push({ paper, until, state, days });
    }
  }
  return out.sort((a, b) => a.until.localeCompare(b.until));
}
