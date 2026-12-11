// The ZKTeco machines' language (ADMS / iClock "push", T23.2), no database. A machine set up with
// our server's address calls us on its own:
//   GET  /iclock/cdata?SN=…&options=all       hello: we answer what to send and from which record
//   POST /iclock/cdata?SN=…&table=ATTLOG&Stamp=…  punches, one a line: PIN, time, state, verify, …
//   POST /iclock/cdata?SN=…&table=OPERLOG|…    other records (users, templates — T23.3/T23.4)
//   GET  /iclock/getrequest?SN=…&INFO=…        "anything for me?" (every few seconds): commands or OK
//   POST /iclock/devicecmd?SN=…                what came of the commands: ID=…&Return=…&CMD=…
// The machine's clock is Dhaka time (we tell it TimeZone=6). Models differ a little: unknown
// verify numbers are kept as numbers (method null), unknown lines are skipped, never an error.
import type { Method } from "./ta-rules";

/** The machine's verify numbers we know. 15 face and 25 palm are ZKTeco's own FAQ; the rest are
 *  what machines commonly send — a real machine may show more (they're kept as numbers). */
export const VERIFY_METHOD: Readonly<Record<number, Method>> = { 0: "PASSWORD", 1: "FINGER", 2: "CARD", 4: "CARD", 15: "FACE", 25: "PALM" };
export const methodOfVerify = (n: number): Method | null => VERIFY_METHOD[n] ?? null;

const DHAKA = 6 * 3600_000;

/** "2026-12-11 08:03:15" on the machine (Dhaka time) → the moment; null when it isn't a time. */
export function machineTime(s: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?$/.exec(s.trim());
  if (!m) return null;
  const [, y, mo, d, h, mi, se] = m.map(Number);
  const t = Date.UTC(y, mo - 1, d, h, mi, se || 0) - DHAKA;
  const back = new Date(t + DHAKA);
  // 2026-02-31 and the like are not times
  if (back.getUTCMonth() !== mo - 1 || back.getUTCDate() !== d || h > 23 || mi > 59) return null;
  return new Date(t);
}

export type Punch = { pin: string; at: Date; state: number; verify: number; method: Method | null };

/** An ATTLOG body: "PIN<TAB>yyyy-mm-dd hh:mm:ss<TAB>state<TAB>verify<TAB>…" a line. Bad lines are skipped. */
export function parseAttLog(body: string): Punch[] {
  const out: Punch[] = [];
  for (const raw of body.split(/\r?\n/)) {
    const f = raw.split("\t");
    if (f.length < 2) continue;
    const pin = f[0].trim();
    const at = machineTime(f[1] ?? "");
    if (!/^\d{1,20}$/.test(pin) || !at) continue;
    const state = Number.parseInt(f[2] ?? "0", 10);
    const verify = Number.parseInt(f[3] ?? "", 10);
    const v = Number.isFinite(verify) ? verify : -1;
    out.push({ pin, at, state: Number.isFinite(state) ? state : 0, verify: v, method: methodOfVerify(v) });
  }
  return out;
}

/** How many lines an upload had (the machine wants "OK: n" back for what we took). */
export const lineCount = (body: string) => body.split(/\r?\n/).filter((l) => l.trim()).length;

/** Our answer to a machine's hello: our options, one a line. */
export function helloReply(serial: string, stamps: { att: string; op: string }): string {
  return [
    `GET OPTION FROM: ${serial}`,
    `ATTLOGStamp=${stamps.att}`,
    `OPERLOGStamp=${stamps.op}`,
    "ATTPHOTOStamp=None",
    "ErrorDelay=30",
    "Delay=10",
    "TransTimes=00:00;14:05",
    "TransInterval=1",
    "TransFlag=TransData AttLog\tOpLog\tEnrollUser\tChgUser\tEnrollFP\tChgFP\tFACE\tUserPic",
    "TimeZone=6",
    "Realtime=1",
    "Encrypt=None",
  ].join("\n");
}

/** The commands waiting for a machine, as it wants them ("C:<id>:<command>" a line), or "OK". */
export const commandsReply = (cmds: readonly { id: number; command: string }[]) => (cmds.length ? cmds.map((c) => `C:${c.id}:${c.command}`).join("\n") : "OK");

/** A devicecmd body: "ID=12&Return=0&CMD=DATA" a line → what came of each command. */
export function parseCommandResults(body: string): { id: number; ret: number }[] {
  const out: { id: number; ret: number }[] = [];
  for (const line of body.split(/\r?\n/)) {
    const p = new URLSearchParams(line.trim());
    const id = Number(p.get("ID"));
    const ret = Number(p.get("Return"));
    if (Number.isInteger(id) && id > 0 && Number.isInteger(ret)) out.push({ id, ret });
  }
  return out;
}

/** getrequest's INFO: "firmware,users,fingerprints,punches,ip,…" (models add more after these). */
export function parseInfo(info: string | null): { info: string; userCount: number | null; fpCount: number | null } | null {
  if (!info) return null;
  const f = info.split(",");
  const n = (s: string | undefined) => (s !== undefined && /^\d+$/.test(s.trim()) ? Number(s.trim()) : null);
  return { info: info.slice(0, 300), userCount: n(f[1]), fpCount: n(f[2]) };
}

/** An options upload ("~DeviceName=…,FaceCount=12,…" or one a line): the face count, when sent. */
export function faceCountOf(body: string): number | null {
  const m = /(?:^|[,\n\r~])FaceCount=(\d+)/i.exec(body);
  return m ? Number(m[1]) : null;
}

/** A machine's serial number as we keep it (letters and digits, at most 40). */
export const cleanSerial = (s: string | null) => (s ?? "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 40);
