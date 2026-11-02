// Student discounts (ADMIN, US-6.3): sibling discount, half free, full free ...
// Always called with `sdb`. Rules:
//   - a discount belongs to one enrollment (this session's class), for one fee type or all fees
//   - PERCENT 0–100 or FIXED taka per invoice; the reason is required, the approver is recorded
//   - never edited: to change one, switch it off and add a new one, so the history stays
//   - at most one active discount per student per fee type ("all fees" counts as its own slot);
//     how they apply to invoices is decided in services/fees.ts (T3.7)
import "server-only";
import { Prisma } from "@prisma/client";
import { amountText } from "@/lib/money";
import { audit } from "@/server/audit";
import type { SchoolDb } from "@/server/db/school-db";
import type { DiscountInput } from "./discount-schema";

export * from "./discount-schema";

type Result = { ok: true; id?: number } | { ok: false; error: string; field?: string };

export const DISCOUNT_SHOWS = ["active", "inactive", "all"] as const;
export type DiscountShow = (typeof DISCOUNT_SHOWS)[number];

/** Discounts of the current session(s), newest first, optionally filtered by student name / ID. */
export async function listDiscounts(sdb: SchoolDb, { show, q }: { show: DiscountShow; q: string }) {
  const rows = await sdb.studentDiscount.findMany({
    where: {
      enrollment: {
        session: { isCurrent: true },
        ...(q ? { student: { OR: [{ studentCode: { contains: q } }, { nameEn: { contains: q } }, { nameBn: { contains: q } }] } } : {}),
      },
      ...(show === "all" ? {} : { isActive: show === "active" }),
    },
    orderBy: [{ isActive: "desc" }, { createdAt: "desc" }, { id: "desc" }],
    select: {
      id: true, type: true, value: true, reason: true, isActive: true, createdAt: true,
      feeType: { select: { nameBn: true, nameEn: true } },
      approvedBy: { select: { email: true, phone: true, staff: { select: { nameBn: true, nameEn: true } } } },
      enrollment: { select: { roll: true, section: { select: { name: true } }, class: { select: { nameBn: true, nameEn: true } }, student: { select: { id: true, studentCode: true, nameBn: true, nameEn: true } } } },
    },
  });
  return rows.map((r) => ({ ...r, value: amountText(r.value) }));
}
export type DiscountRow = Awaited<ReturnType<typeof listDiscounts>>[number];

/** The student's enrollment this session, by Student ID — or why there is none. */
async function currentEnrollment(sdb: SchoolDb, studentCode: string) {
  const s = await sdb.student.findFirst({
    where: { studentCode },
    select: {
      nameEn: true, studentCode: true, status: true,
      enrollments: { where: { status: "ACTIVE", session: { isCurrent: true } }, orderBy: { id: "desc" }, take: 1, select: { id: true } },
    },
  });
  if (!s) return { error: "studentNotFound" } as const;
  if (s.status !== "ACTIVE") return { error: "studentLeft" } as const;
  if (!s.enrollments[0]) return { error: "notEnrolled" } as const;
  return { enrollmentId: s.enrollments[0].id, label: `${s.nameEn} (${s.studentCode})` } as const;
}

/** Is there already an active discount for this student and fee type (null = all fees)? */
const clashes = (sdb: SchoolDb, enrollmentId: number, feeTypeId: number | null, exceptId?: number) =>
  sdb.studentDiscount.count({ where: { enrollmentId, feeTypeId, isActive: true, ...(exceptId ? { id: { not: exceptId } } : {}) } });

export async function addDiscount(sdb: SchoolDb, schoolId: number, input: DiscountInput, actorId: number): Promise<Result> {
  const e = await currentEnrollment(sdb, input.studentCode);
  if ("error" in e) return { ok: false, error: e.error!, field: "studentCode" };
  const feeType = input.feeTypeId === null ? null : await sdb.feeType.findUnique({ where: { id: input.feeTypeId }, select: { isActive: true, nameEn: true } });
  if (input.feeTypeId !== null && !feeType?.isActive) return { ok: false, error: "feeTypeId", field: "feeTypeId" };
  if (await clashes(sdb, e.enrollmentId, input.feeTypeId)) return { ok: false, error: "duplicate", field: "feeTypeId" };

  let id = 0;
  await sdb.$transaction(async (tx) => {
    id = (await tx.studentDiscount.create({
      data: { schoolId, enrollmentId: e.enrollmentId, feeTypeId: input.feeTypeId, type: input.type, value: new Prisma.Decimal(input.value), reason: input.reason, approvedById: actorId },
    })).id;
    await audit(tx, {
      schoolId, userId: actorId, action: "CREATE", entity: "StudentDiscount", entityId: id,
      after: { student: e.label, fee: feeType?.nameEn ?? "all fees", type: input.type, value: input.value, reason: input.reason },
    });
  });
  return { ok: true, id };
}

export async function setDiscountActive(sdb: SchoolDb, schoolId: number, id: number, active: boolean, actorId: number): Promise<Result> {
  const d = await sdb.studentDiscount.findUnique({
    where: { id },
    select: { isActive: true, enrollmentId: true, feeTypeId: true, enrollment: { select: { session: { select: { isCurrent: true } } } } },
  });
  if (!d) return { ok: false, error: "notFound" };
  if (d.isActive === active) return { ok: true };
  // Only this session's discounts are managed here; an old session's stays as it was.
  if (!d.enrollment.session.isCurrent) return { ok: false, error: "oldSession" };
  if (active && (await clashes(sdb, d.enrollmentId, d.feeTypeId, id))) return { ok: false, error: "duplicate" };
  await sdb.$transaction(async (tx) => {
    await tx.studentDiscount.update({ where: { id }, data: { isActive: active } });
    await audit(tx, { schoolId, userId: actorId, action: active ? "ACTIVATE" : "DEACTIVATE", entity: "StudentDiscount", entityId: id, before: { isActive: !active }, after: { isActive: active } });
  });
  return { ok: true };
}
