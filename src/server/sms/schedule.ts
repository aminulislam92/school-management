// Business rules of the SMS queue runner (T5.4). Pure: no database, so they have tests.
//   route     the first driver from `driverOrder`; the phones only when today's SIM limits
//             still have room for this message's parts (that room is reserved for it);
//             otherwise the next driver (urgent → provider) — or wait for the morning
//   morning   messages that wait (due reminders, bulk, notices) go at 09:00 Bangladesh time,
//             never in the night: today if it isn't 9 yet (SIM limits restart at midnight),
//             else tomorrow
import { addDays, dhakaDayStart, toDhakaYmd } from "@/lib/dates";
import type { SmsDriverKind } from "./adapter";

export const MORNING_HOUR = 9;

export function nextMorning(now: Date): Date {
  const today = toDhakaYmd(now);
  const at = new Date(dhakaDayStart(today).getTime() + MORNING_HOUR * 3600_000);
  return now < at ? at : new Date(dhakaDayStart(addDays(today, 1)).getTime() + MORNING_HOUR * 3600_000);
}

export type Route = { to: "gateway" } | { to: "provider" } | { to: "wait"; until: Date };

/** `room`: SIM parts still free today (after the ones already handed to phones). */
export function routeMessage(order: readonly SmsDriverKind[], parts: number, room: number, now: Date): Route {
  for (const d of order) {
    if (d === "PROVIDER_API") return { to: "provider" };
    if (room >= parts) return { to: "gateway" };
  }
  return { to: "wait", until: nextMorning(now) };
}

/** SIM parts free today: each usable SIM's daily limit minus what it sent today, minus what phones still have to send. */
export function gatewayRoom(sims: readonly { dailyLimit: number; sentToday: number }[], pendingParts: number): number {
  return Math.max(0, sims.reduce((s, x) => s + Math.max(0, x.dailyLimit - x.sentToday), 0) - pendingParts);
}
