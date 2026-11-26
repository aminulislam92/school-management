// Help requests (T6.16). A school admin asks the platform (/admin/help, through `sdb`: only their
// school's requests); the super admin answers and moves the status (/super/help, plain `db`: every
// school). The school's admins hear about an answer in the bell; the super admins by email about a
// new request or a school's reply. Status changes are logged in the school's audit log.
import "server-only";
import { db } from "@/lib/db";
import { audit } from "@/server/audit";
import { nextNumber } from "@/server/db/counters";
import { forSchool, type SchoolDb } from "@/server/db/school-db";
import { trySendEmail } from "@/server/email/mailer";
import { notify } from "@/server/notifications/notify";
import type { HelpRecord } from "./help-proof";
import { type HelpInput, helpNumber, type HelpStatus } from "./help-schema";

const author = { select: { displayName: true, email: true, phone: true, staff: { select: { nameBn: true, nameEn: true } } } } as const;
type Author = { displayName: string | null; email: string | null; phone: string | null; staff: { nameBn: string | null; nameEn: string } | null };
export const authorName = (a: Author) => a.staff?.nameBn || a.staff?.nameEn || a.displayName || a.email || a.phone || "—";

const full = {
  id: true, number: true, category: true, subject: true, body: true, contactPhone: true, status: true, createdAt: true, updatedAt: true, closedAt: true, schoolId: true,
  school: { select: { code: true, nameBn: true, nameEn: true } },
  requestedBy: author,
  replies: { orderBy: { id: "asc" as const }, select: { id: true, body: true, fromPlatform: true, createdAt: true, author } },
} as const;

/** One request with its answers, as shown and printed. */
export function toRecord(r: { number: string; school: { code: string; nameBn: string }; requestedBy: Author; createdAt: Date; category: string; subject: string; body: string; contactPhone: string | null; status: string; replies: { createdAt: Date; fromPlatform: boolean; author: Author; body: string }[] }): HelpRecord {
  return {
    number: r.number, school: r.school, requestedBy: authorName(r.requestedBy), createdAt: r.createdAt, category: r.category, subject: r.subject, body: r.body, contactPhone: r.contactPhone, status: r.status,
    replies: r.replies.map((x) => ({ at: x.createdAt, fromPlatform: x.fromPlatform, author: authorName(x.author), body: x.body })),
  };
}

export type TellPlatform = (subject: string, text: string) => Promise<void>;

const emailSuperAdmins: TellPlatform = async (subject, text) => {
  const admins = await db.user.findMany({ where: { schoolId: null, isActive: true, email: { not: null }, roles: { some: { role: "SUPER_ADMIN" } } }, select: { email: true } });
  for (const a of admins) if (a.email) await trySendEmail({ to: a.email, subject, text }).catch(() => undefined);
};

// ── The school's side ────────────────────────────────────────────────

export async function createHelpRequest(sdb: SchoolDb, schoolId: number, userId: number, input: HelpInput, deps: { tell?: TellPlatform; now?: Date } = {}) {
  const now = deps.now ?? new Date();
  const year = Number(now.toLocaleString("en-CA", { timeZone: "Asia/Dhaka", year: "numeric" }));
  const created = await sdb.$transaction(async (tx) => {
    const n = await nextNumber(tx, schoolId, `help:${year}`);
    return tx.helpRequest.create({
      data: { schoolId, number: helpNumber(year, n), requestedById: userId, category: input.category, subject: input.subject, body: input.body, contactPhone: input.contactPhone || null, createdAt: now },
      select: { id: true, number: true, school: { select: { nameBn: true, code: true } } },
    });
  });
  await (deps.tell ?? emailSuperAdmins)(`সাহায্যের অনুরোধ ${created.number} — ${created.school.nameBn}`, `${created.school.nameBn} (${created.school.code}) একটি সাহায্যের অনুরোধ পাঠিয়েছে: ${input.subject}\n\n${input.body}\n\nসুপার অ্যাডমিন প্যানেল → সাহায্যের অনুরোধ।`);
  return created;
}

export const listSchoolHelp = (sdb: SchoolDb) =>
  sdb.helpRequest.findMany({ orderBy: { id: "desc" }, take: 100, select: { id: true, number: true, subject: true, category: true, status: true, createdAt: true, updatedAt: true, _count: { select: { replies: true } } } });

export const schoolHelp = (sdb: SchoolDb, id: number) => sdb.helpRequest.findFirst({ where: { id }, select: full });

/** The school answers on its own request (not once it is closed); a resolved one opens again. */
export async function replyAsSchool(sdb: SchoolDb, id: number, userId: number, body: string, deps: { tell?: TellPlatform; now?: Date } = {}): Promise<{ ok: true } | { ok: false; error: "notFound" | "closed" }> {
  const now = deps.now ?? new Date();
  const r = await sdb.helpRequest.findFirst({ where: { id }, select: { id: true, status: true, number: true, subject: true, school: { select: { nameBn: true } } } });
  if (!r) return { ok: false, error: "notFound" };
  if (r.status === "CLOSED") return { ok: false, error: "closed" };
  await sdb.$transaction(async (tx) => {
    // the request is this school's (found through sdb), so the reply under it is too
    await tx.helpReply.create({ data: { requestId: r.id, authorId: userId, body, createdAt: now } });
    await tx.helpRequest.update({ where: { id: r.id }, data: { status: r.status === "RESOLVED" ? "OPEN" : r.status, updatedAt: now } });
  });
  await (deps.tell ?? emailSuperAdmins)(`উত্তর এসেছে: ${r.number} — ${r.school.nameBn}`, `${r.school.nameBn} সাহায্যের অনুরোধ ${r.number} (${r.subject})-এ উত্তর দিয়েছে:\n\n${body}`);
  return { ok: true };
}

// ── The platform's side (plain db: every school) ───────────────────────────

export async function listAllHelp(status: HelpStatus | "ALL", page: number) {
  const where = status === "ALL" ? {} : { status };
  const [rows, total, open] = await Promise.all([
    db.helpRequest.findMany({ where, orderBy: [{ updatedAt: "desc" }, { id: "desc" }], skip: (page - 1) * 30, take: 30, select: { id: true, number: true, subject: true, category: true, status: true, createdAt: true, updatedAt: true, school: { select: { id: true, nameBn: true, code: true } }, _count: { select: { replies: true } } } }),
    db.helpRequest.count({ where }),
    db.helpRequest.count({ where: { status: { in: ["OPEN", "IN_PROGRESS"] } } }),
  ]);
  return { rows, total, pages: Math.max(1, Math.ceil(total / 30)), open };
}

export const anyHelp = (id: number) => db.helpRequest.findUnique({ where: { id }, select: full });

/** The super admin answers and/or moves the status; the school's admins are told; a status change is logged. */
export async function answerAsPlatform(id: number, superId: number, input: { body: string | null; status: HelpStatus }, now = new Date()): Promise<{ ok: true } | { ok: false; error: "notFound" | "empty" }> {
  const r = await db.helpRequest.findUnique({ where: { id }, select: { id: true, schoolId: true, status: true, number: true } });
  if (!r) return { ok: false, error: "notFound" };
  if (!input.body && input.status === r.status) return { ok: false, error: "empty" };
  const sdb = forSchool(r.schoolId);
  await sdb.$transaction(async (tx) => {
    if (input.body) await tx.helpReply.create({ data: { requestId: r.id, authorId: superId, fromPlatform: true, body: input.body, createdAt: now } });
    const closing = input.status === "CLOSED" || input.status === "RESOLVED";
    await tx.helpRequest.update({ where: { id: r.id }, data: { status: input.status, updatedAt: now, closedAt: closing ? now : null } });
    if (input.status !== r.status) await audit(tx, { schoolId: r.schoolId, userId: superId, action: "UPDATE", entity: "HelpRequest", entityId: r.id, before: { number: r.number, status: r.status }, after: { number: r.number, status: input.status } });
    await notify(tx, { schoolId: r.schoolId, to: { permission: "help.request" }, kind: "help.replied", params: { number: r.number, status: input.status, answered: input.body ? 1 : 0 }, link: `/admin/help/${r.id}` });
  });
  return { ok: true };
}
