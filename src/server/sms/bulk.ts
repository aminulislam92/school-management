// Bulk SMS (T5.9, US-8.2 / 6.8): one message to a group, each one filled in for its person.
// Always `sdb`. Two steps, both with the same list:
//   preview   who gets it, how many SMS parts and credits, the first few texts, who has no
//             number; a fresh `token` for the send
//   send      the same again (the page may be old): if the credits needed changed since the
//             preview, nothing is sent and the new preview is shown; otherwise queued at once
//             (credits all-or-nothing, queue.ts) and written to the AuditLog
// Bulk and due reminders are not urgent: they go by the platform's phones, and wait for the
// next morning when today's SIM limits are used up (runner.ts) — never by the paid provider.
// Never twice: each message has a refKey — "bulk:<token>:<n>" (a double click sends nothing
// more) and "due:<enrollmentId>:<day>" (one due reminder per student per day, whoever sends it).
import "server-only";
import type { SmsPurpose } from "@prisma/client";
import { toDhakaYmd } from "@/lib/dates";
import { audit } from "@/server/audit";
import type { SchoolDb } from "@/server/db/school-db";
import { duesReport } from "@/server/fees/reports";
import { smsAmount, smsClass, smsDate, smsInt, smsLocale, type SmsLocale } from "./auto-text";
import type { BulkInput } from "./bulk-schema";
import { fillTemplate } from "./parts";
import { enqueueSms, planSms, type SmsItem } from "./queue";

export type SmsSchool = { id: number; nameBn: string; nameEn: string };
const nameIn = (x: { nameBn: string | null; nameEn: string }, l: SmsLocale) => (l === "bn" && x.nameBn ? x.nameBn : x.nameEn);

/** Classes and their sections in the current session(s), for the form. */
export async function bulkChoices(sdb: SchoolDb) {
  const [classes, setting, templates] = await Promise.all([
    sdb.schoolClass.findMany({
      where: { isActive: true, sections: { some: { isActive: true } } },
      orderBy: { order: "asc" },
      select: { id: true, nameBn: true, nameEn: true, sections: { where: { isActive: true }, orderBy: [{ shift: "asc" }, { name: "asc" }], select: { id: true, name: true } } },
    }),
    sdb.schoolSetting.findFirst({ select: { smsCreditBalance: true, defaultLocale: true } }),
    sdb.smsTemplate.findMany({ where: { key: { in: ["DUE_REMINDER"] } }, select: { key: true, bodyBn: true, bodyEn: true } }),
  ]);
  const locale = smsLocale(setting?.defaultLocale);
  return { classes, balance: setting?.smsCreditBalance ?? 0, locale, templates: templates.map((t) => ({ key: t.key, body: locale === "bn" ? t.bodyBn : t.bodyEn })) };
}

/** Everyone the message goes to, each with their text. `token` makes the refKeys of this send. */
async function recipients(sdb: SchoolDb, school: SmsSchool, input: BulkInput, token: string, now: Date) {
  const setting = await sdb.schoolSetting.findFirst({ select: { defaultLocale: true } });
  const l = smsLocale(setting?.defaultLocale);
  const today = toDhakaYmd(now);
  const common = { school_name: nameIn(school, l), date: smsDate(today, l) };
  const items: SmsItem[] = [];
  let noPhone = 0;
  let people = 0;
  const add = (to: string | null, vars: Record<string, string>, refKey: string) => {
    people++;
    if (!to) noPhone++;
    else items.push({ to, body: fillTemplate(input.body, { ...common, ...vars }).text, refKey });
  };

  if (input.group === "STAFF") {
    const staff = await sdb.staff.findMany({ where: { isActive: true }, orderBy: { id: "asc" }, select: { phone: true, nameBn: true, nameEn: true } });
    staff.forEach((s, i) => add(s.phone || null, { name: nameIn(s, l) }, `bulk:${token}:${i}`));
    return { items, noPhone, people, purpose: "BULK" as SmsPurpose };
  }
  if (input.group === "DUES") {
    const sessions = await sdb.academicSession.findMany({ where: { isCurrent: true }, select: { id: true } });
    const d = await duesReport(sdb, { sessionIds: sessions.map((s) => s.id), classId: input.classId ?? undefined });
    for (const r of d.rows) {
      if (r.left && !input.withLeft) continue;
      add(r.phone, {
        student_name: nameIn(r, l), class: smsClass(nameIn(r.class, l), r.section), roll: smsInt(r.roll, l),
        amount: smsAmount(r.due, l), months: smsInt(r.months.length, l),
      }, `due:${r.enrollmentId}:${today}`);
    }
    return { items, noPhone, people, purpose: "DUE_REMINDER" as SmsPurpose };
  }
  const enrollments = await sdb.enrollment.findMany({
    where: {
      status: "ACTIVE", session: { isCurrent: true }, student: { status: "ACTIVE" },
      ...(input.group === "CLASS" ? { classId: input.classId! } : {}), ...(input.group === "SECTION" ? { sectionId: input.sectionId! } : {}),
    },
    orderBy: [{ class: { order: "asc" } }, { section: { name: "asc" } }, { roll: "asc" }, { id: "asc" }],
    select: {
      id: true, roll: true, class: { select: { nameBn: true, nameEn: true } }, section: { select: { name: true } },
      student: { select: { nameBn: true, nameEn: true, guardians: { orderBy: [{ isPrimary: "desc" }, { id: "asc" }], take: 1, select: { guardian: { select: { phone: true } } } } } },
    },
  });
  enrollments.forEach((e, i) =>
    add(e.student.guardians[0]?.guardian.phone ?? null, { student_name: nameIn(e.student, l), class: smsClass(nameIn(e.class, l), e.section.name), roll: smsInt(e.roll, l) }, `bulk:${token}:${i}`),
  );
  return { items, noPhone, people, purpose: "BULK" as SmsPurpose };
}

/** Leave out what was already queued or sent (the same send twice; a due reminder already sent today). */
export async function fresh(sdb: SchoolDb, items: SmsItem[]) {
  const keys = items.map((i) => i.refKey!);
  const had = new Set<string>();
  for (let i = 0; i < keys.length; i += 1000) {
    const rows = await sdb.smsMessage.findMany({ where: { refKey: { in: keys.slice(i, i + 1000) }, status: { not: "CANCELLED" } }, select: { refKey: true } });
    for (const r of rows) had.add(r.refKey!);
  }
  return { items: items.filter((i) => !had.has(i.refKey!)), already: had.size };
}

export type BulkPreview = {
  token: string; people: number; noPhone: number; already: number; messages: number; duplicates: number; badPhone: number;
  parts: number; credits: number; balance: number; samples: string[];
};

export async function previewBulk(sdb: SchoolDb, school: SmsSchool, input: BulkInput, token: string, now = new Date()): Promise<BulkPreview> {
  const r = await recipients(sdb, school, input, token, now);
  const f = await fresh(sdb, r.items);
  const plan = await planSms(sdb, f.items, r.purpose);
  return {
    token, people: r.people, noPhone: r.noPhone, already: f.already, messages: plan.messages.length,
    duplicates: plan.skipped.filter((s) => s.reason === "duplicate").length,
    badPhone: plan.skipped.filter((s) => s.reason === "phone").length,
    parts: plan.parts, credits: plan.credits, balance: plan.balance, samples: plan.messages.slice(0, 3).map((m) => m.body),
  };
}

export type BulkSend =
  | { ok: true; queued: number; credits: number; balance: number }
  | { ok: false; error: "changed"; preview: BulkPreview }
  | { ok: false; error: "credits"; needed: number; balance: number }
  | { ok: false; error: "nothing" | "tooMany" };

/** Send what the preview showed. `expectCredits`: the preview's number; anything else → show again. */
export async function sendBulk(sdb: SchoolDb, school: SmsSchool, input: BulkInput, token: string, expectCredits: number, actorId: number, now = new Date()): Promise<BulkSend> {
  const r = await recipients(sdb, school, input, token, now);
  const f = await fresh(sdb, r.items);
  const plan = await planSms(sdb, f.items, r.purpose);
  if (plan.credits !== expectCredits) return { ok: false, error: "changed", preview: await previewBulk(sdb, school, input, token, now) };
  const q = await enqueueSms(sdb, school.id, f.items, r.purpose);
  if (!q.ok) return q.error === "credits" ? { ok: false, error: "credits", needed: q.needed, balance: q.balance } : { ok: false, error: q.error };
  await audit(sdb, {
    schoolId: school.id, userId: actorId, action: "BULK_SMS", entity: "SmsMessage", entityId: token,
    after: { group: input.group, classId: input.classId, sectionId: input.sectionId, messages: q.queued, credits: q.credits, text: input.body.slice(0, 200) },
  });
  const s = await sdb.schoolSetting.findFirst({ select: { smsCreditBalance: true } });
  return { ok: true, queued: q.queued, credits: q.credits, balance: s?.smsCreditBalance ?? 0 };
}
