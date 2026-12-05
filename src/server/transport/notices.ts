// Messages to a route's families (T17.4), always through `sdb`; the caller checks transport.manage.
// The riders now (the whole route or one stop): every studying rider's own login and guardians get
// it on the bell ("transport.notice"); by SMS to each rider's first guardian only when asked, by
// someone who may send SMS (sms.send), in a school whose plan has SMS — credits all-or-nothing
// (queue.ts), never twice for the same message (refKey). Kept for the portal; logged.
import "server-only";
import type { Role } from "@prisma/client";
import { audit } from "@/server/audit";
import { can } from "@/server/auth/permissions";
import type { SchoolDb } from "@/server/db/school-db";
import { notify } from "@/server/notifications/notify";
import { portalUsers } from "@/server/notifications/portal-events";
import { schoolFeaturesAt } from "@/server/school/plan-access";
import { enqueueSms } from "@/server/sms/queue";

type Sent = { ok: true; id: number; told: number; sms: null | { queued: number; credits: number } | { error: "credits" | "nothing" | "noSms" | "notAllowed"; needed?: number; balance?: number } };

export async function sendRouteNotice(
  sdb: SchoolDb, schoolId: number, actor: { id: number; roles: readonly Role[] }, routeId: number,
  input: { body: string; stopId: number | null; sms: boolean }, now = new Date(),
): Promise<Sent | { ok: false; error: string }> {
  const route = await sdb.transportRoute.findFirst({ where: { id: routeId }, select: { id: true, name: true } });
  if (!route) return { ok: false, error: "notFound" };
  const stop = input.stopId ? await sdb.routeStop.findFirst({ where: { id: input.stopId, routeId, isActive: true }, select: { id: true, name: true } }) : null;
  if (input.stopId && !stop) return { ok: false, error: "stopId" };
  const riders = await sdb.transportAssignment.findMany({
    where: { routeId, status: "ACTIVE", ...(stop ? { stopId: stop.id } : {}), enrollment: { status: "ACTIVE", session: { isCurrent: true } } },
    select: { enrollmentId: true, enrollment: { select: { student: { select: { id: true, guardians: { orderBy: [{ isPrimary: "desc" }, { id: "asc" }], take: 1, select: { guardian: { select: { phone: true } } } } } } } } },
  });
  if (riders.length === 0) return { ok: false, error: "noRiders" };

  const notice = await sdb.transportNotice.create({ data: { schoolId, routeId, stopId: stop?.id ?? null, body: input.body, sentById: actor.id, createdAt: now }, select: { id: true } });
  // the bell: one notification per login (a guardian of two riders gets it once)
  const users = await portalUsers(sdb, riders.map((r) => r.enrollment.student.id));
  const ids = [...new Set([...users.values()].flat())];
  const where = stop ? `${route.name} (${stop.name})` : route.name;
  const told = ids.length
    ? await notify(sdb, { schoolId, to: { userIds: ids, except: actor.id }, kind: "transport.notice", params: { route: where, text: input.body.slice(0, 160) }, link: "/portal/transport", refKey: `tnotice:${notice.id}`, at: now })
    : 0;

  let sms: Sent["sms"] = null;
  if (input.sms) {
    if (!can(actor.roles, "sms.send")) sms = { error: "notAllowed" };
    else if (!(await schoolFeaturesAt(schoolId, now)).has("sms")) sms = { error: "noSms" };
    else {
      const items = riders.flatMap((r) => {
        const phone = r.enrollment.student.guardians[0]?.guardian.phone;
        return phone ? [{ to: phone, body: `${where}: ${input.body}`, refKey: `tnotice:${notice.id}:${r.enrollmentId}` }] : [];
      });
      const q = await enqueueSms(sdb, schoolId, items, "NOTICE");
      sms = q.ok ? { queued: q.queued, credits: q.credits } : q.error === "credits" ? { error: "credits", needed: q.needed, balance: q.balance } : { error: "nothing" };
    }
  }
  const smsQueued = sms && "queued" in sms ? sms.queued : 0;
  await sdb.transportNotice.update({ where: { id: notice.id }, data: { told, smsQueued } });
  await audit(sdb, { schoolId, userId: actor.id, action: "SEND", entity: "TransportNotice", entityId: notice.id, after: { route: route.name, stop: stop?.name ?? null, riders: riders.length, told, sms: smsQueued } });
  return { ok: true, id: notice.id, told, sms };
}

/** A route's recent messages (newest first); `stopId`: only those for the whole route or that stop. */
export function routeNotices(sdb: SchoolDb, routeId: number, opts: { stopId?: number; take?: number } = {}) {
  return sdb.transportNotice.findMany({
    where: { routeId, ...(opts.stopId ? { OR: [{ stopId: null }, { stopId: opts.stopId }] } : {}) },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: opts.take ?? 10,
    select: { id: true, body: true, createdAt: true, told: true, smsQueued: true, stop: { select: { name: true } } },
  });
}
