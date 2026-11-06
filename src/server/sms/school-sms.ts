// The school's SMS pages (ADMIN, T5.10): the log of every SMS, the credit history, and its own
// texts. Always `sdb`.
import "server-only";
import type { Prisma } from "@prisma/client";
import { addMonths, dhakaDayStart } from "@/lib/dates";
import { audit } from "@/server/audit";
import type { SchoolDb } from "@/server/db/school-db";
import { DEFAULT_SMS_TEMPLATES } from "@/server/school-defaults";
import { LOG_PAGE_SIZE, type LogQuery } from "./log-query";
import { TEMPLATE_KEYS, type TemplateKey } from "./template-schema";

const monthRange = (month: string) => ({ gte: dhakaDayStart(`${month}-01`), lt: dhakaDayStart(addMonths(`${month}-01`, 1)) });

const logWhere = (q: LogQuery): Prisma.SmsMessageWhereInput => ({
  ...(q.purpose ? { purpose: q.purpose } : {}),
  ...(q.status ? { status: q.status } : {}),
  ...(q.phone ? { to: q.phone.length === 11 ? q.phone : { contains: q.phone } } : {}),
  ...(q.month ? { createdAt: monthRange(q.month) } : {}),
});

export async function smsLog(sdb: SchoolDb, q: LogQuery) {
  const where = logWhere(q);
  const [rows, total, byStatus] = await Promise.all([
    sdb.smsMessage.findMany({
      where, orderBy: [{ createdAt: "desc" }, { id: "desc" }], skip: (q.page - 1) * LOG_PAGE_SIZE, take: LOG_PAGE_SIZE,
      select: { id: true, to: true, body: true, parts: true, credits: true, purpose: true, status: true, error: true, createdAt: true, sendAfter: true, sentAt: true, deliveredAt: true },
    }),
    sdb.smsMessage.count({ where }),
    sdb.smsMessage.groupBy({ by: ["status"], where, _count: { _all: true }, _sum: { credits: true } }),
  ]);
  const n = (s: string) => byStatus.find((x) => x.status === s)?._count._all ?? 0;
  return {
    rows, total, pages: Math.max(1, Math.ceil(total / LOG_PAGE_SIZE)),
    counts: { waiting: n("QUEUED") + n("SENDING"), sent: n("SENT"), delivered: n("DELIVERED"), failed: n("FAILED"), cancelled: n("CANCELLED") },
    credits: byStatus.reduce((t, x) => t + (x._sum.credits ?? 0), 0),
  };
}

/** Every SMS for these filters (newest first) for the Excel / PDF file, at most `max`. */
export async function smsLogAll(sdb: SchoolDb, q: LogQuery, max: number) {
  const rows = await sdb.smsMessage.findMany({
    where: logWhere(q), orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: max + 1,
    select: { id: true, to: true, body: true, parts: true, credits: true, purpose: true, status: true, error: true, createdAt: true, sentAt: true, deliveredAt: true },
  });
  return { rows: rows.slice(0, max), more: rows.length > max };
}

/** The credit history: purchases, use, refunds and corrections, newest first. */
export async function creditHistory(sdb: SchoolDb, take = 30) {
  const [rows, s] = await Promise.all([
    sdb.smsCreditTransaction.findMany({ orderBy: [{ createdAt: "desc" }, { id: "desc" }], take, select: { id: true, type: true, credits: true, amount: true, note: true, createdAt: true } }),
    sdb.schoolSetting.findFirst({ select: { smsCreditBalance: true } }),
  ]);
  return { balance: s?.smsCreditBalance ?? 0, rows: rows.map((r) => ({ ...r, amount: r.amount?.toString() ?? null })) };
}

const fallback = (key: TemplateKey) => DEFAULT_SMS_TEMPLATES.find((d) => d.key === key)!;

/** Every editable text: the school's own, or the built-in one (`isDefault`). */
export async function smsTemplates(sdb: SchoolDb) {
  const rows = await sdb.smsTemplate.findMany({ where: { key: { in: [...TEMPLATE_KEYS] } }, select: { key: true, bodyBn: true, bodyEn: true } });
  return TEMPLATE_KEYS.map((key) => {
    const own = rows.find((r) => r.key === key);
    const d = fallback(key);
    const t = own ?? d;
    return { key, bodyBn: t.bodyBn, bodyEn: t.bodyEn, isDefault: !own || (own.bodyBn === d.bodyBn && own.bodyEn === d.bodyEn) };
  });
}

/** Save one text (both languages). `null` = back to the built-in text. */
export async function saveTemplate(sdb: SchoolDb, schoolId: number, key: TemplateKey, body: { bodyBn: string; bodyEn: string } | null, actorId: number) {
  const next = body ?? { bodyBn: fallback(key).bodyBn, bodyEn: fallback(key).bodyEn };
  const before = await sdb.smsTemplate.findFirst({ where: { key }, select: { bodyBn: true, bodyEn: true } });
  const was = before ?? { bodyBn: fallback(key).bodyBn, bodyEn: fallback(key).bodyEn };
  if (was.bodyBn === next.bodyBn && was.bodyEn === next.bodyEn && before) return { changed: false };
  await sdb.$transaction(async (tx) => {
    await tx.smsTemplate.upsert({ where: { schoolId_key: { schoolId, key } }, create: { schoolId, key, ...next }, update: next });
    await audit(tx, { schoolId, userId: actorId, action: body ? "UPDATE" : "RESET", entity: "SmsTemplate", entityId: key, before: was, after: next });
  });
  return { changed: true };
}
