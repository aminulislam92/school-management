// The maintenance form on /super/settings (T7.10): pure, no database, so the form can use the
// limits too.
export const MAINTENANCE_NOTE_MAX = 200;

export type MaintenanceInput = { on: boolean; note: string | null; until: Date | null };
export type MaintenanceFormError = "noteLong" | "noteHtml" | "until";

/** `until` comes from <input type="datetime-local">: "2026-11-19T22:00", Dhaka time. */
export function parseMaintenanceForm(get: (name: string) => string | null, now = new Date()): { ok: true; value: MaintenanceInput } | { ok: false; error: MaintenanceFormError } {
  const on = get("on") === "on";
  const note = (get("note") ?? "").replace(/\s+/g, " ").trim();
  if (note.length > MAINTENANCE_NOTE_MAX) return { ok: false, error: "noteLong" };
  if (/[<>]/.test(note)) return { ok: false, error: "noteHtml" };
  const raw = (get("until") ?? "").trim();
  let until: Date | null = null;
  if (raw) {
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(raw)) return { ok: false, error: "until" };
    until = new Date(`${raw}:00+06:00`);
    // an end in the past (or more than a week away) is a typing mistake
    if (Number.isNaN(until.getTime()) || until <= now || until.getTime() - now.getTime() > 7 * 86_400_000) return { ok: false, error: "until" };
  }
  // switched off: the note and the time are of no use any more
  return { ok: true, value: on ? { on, note: note || null, until } : { on: false, note: null, until: null } };
}

/** A Date as the value of a datetime-local input, in Dhaka time. */
export function toDhakaInput(d: Date | null): string {
  if (!d) return "";
  return new Date(d.getTime() + 6 * 3600_000).toISOString().slice(0, 16);
}
