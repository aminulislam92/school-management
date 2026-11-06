// Which SIM sends a message (US-8.3, decision 14). Pure: no database, so it has tests.
//   usable     active, not paused, its phone online, today's parts + this message ≤ daily limit
//              (default 190, counted in SMS parts, restarting at midnight Bangladesh time),
//              and fewer than `perMinute` messages handed to it in the last minute
//   best       the recipient's own operator first (on-net SMS is usually cheaper), then the SIM
//              that sent least today (spreads the load, so no SIM stands out), then the lowest id
//   operator   from the number: 017/013 GP, 018/016 Robi (Airtel), 019/014 Banglalink, 015 Teletalk
import type { SimOperator } from "@prisma/client";

export function operatorOf(phone: string): SimOperator | null {
  const p = phone.replace(/^(\+?88)/, "").slice(0, 3);
  return ({ "017": "GP", "013": "GP", "018": "ROBI", "016": "ROBI", "019": "BANGLALINK", "014": "BANGLALINK", "015": "TELETALK" } as const)[p] ?? null;
}

export type SimState = { id: number; operator: SimOperator; dailyLimit: number; perMinute: number; sentToday: number; lastMinute: number };

export function pickSim(sims: readonly SimState[], to: string, parts: number): SimState | null {
  const op = operatorOf(to);
  const usable = sims.filter((s) => s.sentToday + parts <= s.dailyLimit && s.lastMinute < s.perMinute);
  usable.sort((a, b) => Number(b.operator === op) - Number(a.operator === op) || a.sentToday - b.sentToday || a.id - b.id);
  return usable[0] ?? null;
}

/** After this many failures in a row a SIM rests for an hour (it may be blocked: check it). */
export const PAUSE_AFTER_FAILS = 3;
export const PAUSE_MINUTES = 60;
