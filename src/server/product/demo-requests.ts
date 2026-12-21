// "Free demo" requests from the product website (leads), and following them up on /super/leads.
// A request is saved (an address may send DEMO_REQUESTS_PER_IP_HOUR an hour), then one SMS goes to
// the super admin's alert number (PlatformSetting.alertPhone) through the provider — best effort:
// the request is kept even when the SMS can't go. Belongs to no school: plain `db`.
import "server-only";
import { createTranslator } from "next-intl";
import bn from "../../../messages/bn.json";
import { db } from "@/lib/db";
import { audit } from "@/server/audit";
import { sendViaProvider, type ProviderSend } from "@/server/sms/drivers/provider-api";
import { smsParts } from "@/server/sms/parts";
import { DEMO_REQUESTS_PER_IP_HOUR, type DemoRequestInput, type DemoStatus } from "./product-site-schema";

type Send = (m: { id: number; to: string; body: string; parts: number; purpose: "SYSTEM" }) => Promise<ProviderSend>;

export async function createDemoRequest(
  input: DemoRequestInput,
  ip: string | null,
  now = new Date(),
  { send = ((m) => sendViaProvider(m)) as Send } = {},
): Promise<{ ok: true; id: number; alerted: boolean } | { ok: false; error: "tooMany" }> {
  if (ip) {
    const recent = await db.demoRequest.count({ where: { ip, createdAt: { gte: new Date(now.getTime() - 3_600_000) } } });
    if (recent >= DEMO_REQUESTS_PER_IP_HOUR) return { ok: false, error: "tooMany" };
  }
  const r = await db.demoRequest.create({ data: { ...input, ip, createdAt: now }, select: { id: true } });
  let alerted = false;
  try {
    const setting = await db.platformSetting.findUnique({ where: { id: 1 }, select: { alertPhone: true } });
    if (setting?.alertPhone) {
      // Always Bangla: the super admin's own phone.
      const t = createTranslator({ locale: "bn", messages: bn, namespace: "productSite.alert" });
      const body = t("sms", { school: input.school, name: input.name, phone: input.phone, students: input.students ?? 0 }).slice(0, 300);
      alerted = (await send({ id: 0, to: setting.alertPhone, body, parts: smsParts(body).parts, purpose: "SYSTEM" })).ok;
    }
  } catch {
    alerted = false; // the request is saved; the list shows it
  }
  return { ok: true, id: r.id, alerted };
}

export type DemoRequestFilter = { status: DemoStatus | null };

export async function listDemoRequests(f: DemoRequestFilter) {
  const [rows, counts] = await Promise.all([
    db.demoRequest.findMany({
      where: f.status ? { status: f.status } : {},
      orderBy: { createdAt: "desc" },
      take: 300,
      select: { id: true, name: true, school: true, district: true, students: true, phone: true, message: true, status: true, note: true, createdAt: true, updatedAt: true },
    }),
    db.demoRequest.groupBy({ by: ["status"], _count: { _all: true } }),
  ]);
  return { rows, counts: Object.fromEntries(counts.map((c) => [c.status, c._count._all])) as Partial<Record<DemoStatus, number>> };
}

/** New requests not yet answered: the menu's badge. */
export const newDemoRequests = () => db.demoRequest.count({ where: { status: "NEW" } });

export async function updateDemoRequest(id: number, status: DemoStatus, note: string | null, actorId: number): Promise<boolean> {
  const before = await db.demoRequest.findUnique({ where: { id }, select: { status: true, note: true } });
  if (!before) return false;
  await db.$transaction(async (tx) => {
    await tx.demoRequest.update({ where: { id }, data: { status, note } });
    await audit(tx, { schoolId: null, userId: actorId, action: "UPDATE", entity: "DemoRequest", entityId: id, before, after: { status, note } });
  });
  return true;
}
