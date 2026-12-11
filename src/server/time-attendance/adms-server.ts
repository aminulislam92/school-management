// What the server does when a ZKTeco machine calls (T23.2; the language: adms.ts). The school is
// the machine's: found by its serial number, never by the address it called. A machine is heard
// only when it is registered and switched on, its school is open (ACTIVE), has the module, isn't
// view-only and isn't a demo school. Otherwise the answer is a refusal and nothing is saved — the
// machine keeps its punches and sends them again later, so nothing is lost. Plain `db` with the
// machine's own schoolId on every row (a machine has no login; the serial is its key).
import "server-only";
import { db } from "@/lib/db";
import { schoolFeaturesAt } from "@/server/school/plan-access";
import { schoolSubscriptionAt } from "@/server/school/subscription-access";
import { cleanSerial, commandsReply, faceCountOf, helloReply, lineCount, parseAttLog, parseCommandResults, parseInfo } from "./adms";

/** A command handed out and not answered for this long is handed out again. */
export const RESEND_MS = 10 * 60_000;
const BATCH = 10;

export type Refusal = "unknown" | "off" | "school" | "module" | "readOnly";
type Machine = { id: number; schoolId: number; serial: string; attStamp: string; opStamp: string };
type Heard = { ok: true; device: Machine } | { ok: false; why: Refusal };

/** The machine behind a serial number, if we listen to it now; it was seen (online) either way. */
export async function hear(serialRaw: string | null, ip: string | null, now: Date): Promise<Heard> {
  const serial = cleanSerial(serialRaw);
  if (!serial) return { ok: false, why: "unknown" };
  const d = await db.attendanceDevice.findUnique({ where: { serial }, select: { id: true, schoolId: true, serial: true, attStamp: true, opStamp: true, isActive: true, school: { select: { status: true, isDemo: true } } } });
  if (!d) return { ok: false, why: "unknown" };
  await db.attendanceDevice.update({ where: { id: d.id }, data: { lastSeenAt: now, ...(ip ? { lastIp: ip.slice(0, 45) } : {}) } });
  if (!d.isActive) return { ok: false, why: "off" };
  if (d.school.status !== "ACTIVE" || d.school.isDemo) return { ok: false, why: "school" };
  if (!(await schoolFeaturesAt(d.schoolId, now)).has("timeAttendance")) return { ok: false, why: "module" };
  if ((await schoolSubscriptionAt(d.schoolId, now)).readOnly) return { ok: false, why: "readOnly" };
  return { ok: true, device: { id: d.id, schoolId: d.schoolId, serial: d.serial, attStamp: d.attStamp, opStamp: d.opStamp } };
}

/** GET /iclock/cdata: the hello. */
export const hello = (m: Machine) => helloReply(m.serial, { att: m.attStamp, op: m.opStamp });

/** POST /iclock/cdata: an upload. Punches are kept (each once); other tables are acknowledged
 *  (users and templates: T23.3/T23.4). The answer the machine expects: "OK: n". */
export async function upload(m: Machine, table: string, stamp: string | null, body: string): Promise<{ text: string; saved: number }> {
  const goodStamp = stamp && /^\d{1,20}$/.test(stamp) ? stamp : null;
  if (table === "ATTLOG") {
    const punches = parseAttLog(body);
    const saved = punches.length
      ? (await db.attendancePunch.createMany({ data: punches.map((p) => ({ schoolId: m.schoolId, deviceId: m.id, pin: p.pin, punchedAt: p.at, verify: p.verify, method: p.method, state: p.state })), skipDuplicates: true })).count
      : 0;
    if (goodStamp) await db.attendanceDevice.update({ where: { id: m.id }, data: { attStamp: goodStamp } });
    return { text: `OK: ${lineCount(body)}`, saved };
  }
  if (table === "OPERLOG" && goodStamp) await db.attendanceDevice.update({ where: { id: m.id }, data: { opStamp: goodStamp } });
  if (table === "options") {
    const faces = faceCountOf(body);
    if (faces !== null) await db.attendanceDevice.update({ where: { id: m.id }, data: { faceCount: faces } });
  }
  return { text: `OK: ${lineCount(body)}`, saved: 0 };
}

/** GET /iclock/getrequest: the machine's counts, and the commands waiting for it (a few at a time). */
export async function nextCommands(m: Machine, info: string | null, now: Date): Promise<string> {
  const i = parseInfo(info);
  if (i) await db.attendanceDevice.update({ where: { id: m.id }, data: { info: i.info, ...(i.userCount !== null ? { userCount: i.userCount } : {}), ...(i.fpCount !== null ? { fpCount: i.fpCount } : {}) } });
  const due = await db.deviceCommand.findMany({
    where: { deviceId: m.id, doneAt: null, OR: [{ sentAt: null }, { sentAt: { lt: new Date(now.getTime() - RESEND_MS) } }] },
    orderBy: { id: "asc" },
    take: BATCH,
    select: { id: true, command: true },
  });
  if (due.length) await db.deviceCommand.updateMany({ where: { id: { in: due.map((c) => c.id) } }, data: { sentAt: now } });
  return commandsReply(due);
}

/** POST /iclock/devicecmd: what came of the commands (only this machine's). */
export async function commandResults(m: Machine, body: string, now: Date): Promise<number> {
  let n = 0;
  for (const r of parseCommandResults(body)) n += (await db.deviceCommand.updateMany({ where: { id: r.id, deviceId: m.id }, data: { doneAt: now, returnCode: r.ret } })).count;
  return n;
}
