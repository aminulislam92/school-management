// Quotas (T10.5). Always `sdb`. Rules: quota-schema.ts and services/admission-selection.ts.
//   saveQuotas     the circular page: which quotas, how many seats, twins together — until a
//                  class's result is published (the lists are fixed then)
//   claimQuota     the parent, from their copy (no login; the token is the key): one quota, and
//                  a twin's / brother's or sister's application number — until the class is chosen
//   setQuota       the office: the claim as checked (set, changed, refused), until the result
import "server-only";
import type { AdmissionQuota, Prisma } from "@prisma/client";
import { audit } from "@/server/audit";
import type { SchoolDb } from "@/server/db/school-db";
import { cleanAppNo, quotasOn, readQuotas, type QuotaKind, type QuotaRules } from "./quota-schema";

type Result = { ok: true } | { ok: false; error: string };

export async function saveQuotas(sdb: SchoolDb, schoolId: number, circularId: number, rules: QuotaRules, actorId: number): Promise<Result> {
  const c = await sdb.admissionCircular.findUnique({ where: { id: circularId }, select: { quotas: true, seats: { select: { resultAt: true } } } });
  if (!c) return { ok: false, error: "notFound" };
  if (c.seats.some((s) => s.resultAt)) return { ok: false, error: "published" };
  const was = readQuotas(c.quotas);
  if (JSON.stringify(was) === JSON.stringify(rules)) return { ok: true };
  await sdb.$transaction(async (tx) => {
    await tx.admissionCircular.update({ where: { id: circularId }, data: { quotas: rules as unknown as Prisma.InputJsonValue } });
    await audit(tx, { schoolId, userId: actorId, action: "UPDATE", entity: "AdmissionCircular", entityId: circularId, before: { quotas: JSON.stringify(was) }, after: { quotas: JSON.stringify(rules) } });
  });
  return { ok: true };
}

const claimSelect = {
  id: true, appNo: true, seatId: true, status: true, quota: true, quotaRefused: true, twinAppNo: true,
  seat: { select: { selectedAt: true, resultAt: true } }, circular: { select: { quotas: true } },
} as const;

type Claim = { quota: string; twin: string };

/** Checks a claim against the circular's rules: the quota offered, the twin another application of the same class. */
async function checked(sdb: SchoolDb, a: { id: number; seatId: number }, rules: QuotaRules, claim: Claim) {
  const quota = claim.quota ? (rules.list.some((r) => r.kind === claim.quota) ? (claim.quota as QuotaKind) : undefined) : null;
  if (quota === undefined) return { ok: false as const, error: "quota" };
  let twin: string | null = null;
  if (claim.twin.trim()) {
    if (!rules.twins) return { ok: false as const, error: "twin" };
    twin = cleanAppNo(claim.twin);
    const other = twin ? await sdb.admissionApplication.findFirst({ where: { appNo: twin, seatId: a.seatId, id: { not: a.id }, status: { not: "REJECTED" } }, select: { id: true } }) : null;
    if (!other) return { ok: false as const, error: "twin" };
  }
  return { ok: true as const, quota, twin };
}

export async function claimQuota(sdb: SchoolDb, schoolId: number, token: string, claim: Claim): Promise<Result> {
  if (!/^[A-Za-z0-9_-]{20,40}$/.test(token)) return { ok: false, error: "notFound" };
  const a = await sdb.admissionApplication.findUnique({ where: { token }, select: claimSelect });
  if (!a) return { ok: false, error: "notFound" };
  const rules = readQuotas(a.circular.quotas);
  if (!quotasOn(rules)) return { ok: false, error: "off" };
  if (a.seat.selectedAt || !["SUBMITTED", "PAID"].includes(a.status)) return { ok: false, error: "closed" };
  if (a.quotaRefused) return { ok: false, error: "refused" }; // the office checked it: only the office changes it now
  const c = await checked(sdb, a, rules, claim);
  if (!c.ok) return c;
  if (c.quota === a.quota && c.twin === a.twinAppNo) return { ok: true };
  await sdb.$transaction(async (tx) => {
    await tx.admissionApplication.update({ where: { id: a.id }, data: { quota: c.quota as AdmissionQuota | null, twinAppNo: c.twin } });
    await audit(tx, { schoolId, userId: null, action: "UPDATE", entity: "AdmissionApplication", entityId: a.id, before: { quota: a.quota, twin: a.twinAppNo }, after: { app: a.appNo, quota: c.quota, twin: c.twin, by: "parent" } });
  });
  return { ok: true };
}

export async function setQuota(sdb: SchoolDb, schoolId: number, applicationId: number, claim: Claim & { refused: boolean }, actorId: number): Promise<Result> {
  const a = await sdb.admissionApplication.findUnique({ where: { id: applicationId }, select: claimSelect });
  if (!a) return { ok: false, error: "notFound" };
  if (a.seat.resultAt) return { ok: false, error: "published" };
  const rules = readQuotas(a.circular.quotas);
  const c = await checked(sdb, a, rules, claim);
  if (!c.ok) return c;
  const refused = !!c.quota && claim.refused;
  const before = { quota: a.quota, refused: a.quotaRefused, twin: a.twinAppNo };
  const after = { quota: c.quota, refused, twin: c.twin };
  if (JSON.stringify(before) === JSON.stringify(after)) return { ok: true };
  await sdb.$transaction(async (tx) => {
    await tx.admissionApplication.update({ where: { id: a.id }, data: { quota: c.quota as AdmissionQuota | null, quotaRefused: refused, twinAppNo: c.twin } });
    await audit(tx, { schoolId, userId: actorId, action: "UPDATE", entity: "AdmissionApplication", entityId: a.id, before, after: { app: a.appNo, ...after } });
  });
  return { ok: true };
}
