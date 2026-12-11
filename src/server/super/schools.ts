// Creating and listing schools (super admin only). Uses the plain `db`:
// the super admin works across schools.
import { randomInt } from "node:crypto";
import type { SchoolStatus } from "@prisma/client";
import { Prisma as P } from "@prisma/client";
import { db } from "@/lib/db";
import { defaultSession, sessionTypesFor } from "@/server/academic/session-schema";
import { hashPassword } from "@/server/auth/password";
import {
  BD_GRADE_SCALE,
  DEFAULT_CLASSES,
  DEFAULT_FEE_TYPES,
  DEFAULT_LEAVE_TYPES,
  DEFAULT_GROUPS,
  DEFAULT_SMS_TEMPLATES,
} from "@/server/school-defaults";
import type { NewSchoolErrors, NewSchoolInput, SchoolStatusInput } from "./school-schema";

export * from "./school-schema";

// No 0/O, 1/l/I: easy to read out over the phone.
const TEMP_CHARS = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/** A readable 10-character temporary password with letters and digits. */
export function generateTempPassword(): string {
  for (;;) {
    let pw = "";
    for (let i = 0; i < 10; i++) pw += TEMP_CHARS[randomInt(TEMP_CHARS.length)];
    if (/[a-zA-Z]/.test(pw) && /\d/.test(pw)) return pw;
  }
}

export type CreateSchoolResult =
  | { ok: true; schoolId: number; code: string; adminLogin: string; tempPassword: string }
  | { ok: false; errors: NewSchoolErrors };

/**
 * Creates a school with everything it needs to start, in ONE transaction:
 * school + settings, classes and groups for its levels, grade scale, fee types,
 * SMS templates, the current session, a trial subscription and the first ADMIN.
 * If any step fails, nothing is saved.
 */
export async function createSchool(
  input: NewSchoolInput,
  actorId: number,
  now = new Date(),
): Promise<CreateSchoolResult> {
  if (await db.school.findUnique({ where: { code: input.code }, select: { id: true } })) {
    return { ok: false, errors: { code: "codeTaken" } };
  }
  const plan = await db.plan.findUnique({ where: { id: input.planId }, select: { isActive: true } });
  if (!plan?.isActive) return { ok: false, errors: { planId: "plan" } };

  const tempPassword = generateTempPassword();
  const passwordHash = await hashPassword(tempPassword);
  const hasGroups = input.levels.some((l) => l === "SECONDARY" || l === "HIGHER_SECONDARY");

  const school = await db.$transaction(async (tx) => {
    const school = await tx.school.create({
      data: {
        code: input.code,
        nameBn: input.nameBn,
        nameEn: input.nameEn,
        eiin: input.eiin,
        board: input.board,
        levels: input.levels,
        phone: input.phone,
        email: input.email,
        district: input.district,
        upazila: input.upazila,
        setting: {
          create: {
            weeklyHolidays: ["FRI"],
            // Students log in from Class Six (order 9) when the school has secondary classes.
            studentLoginFromOrder: hasGroups ? 9 : null,
          },
        },
      },
    });
    const schoolId = school.id;

    await tx.schoolClass.createMany({
      data: DEFAULT_CLASSES.filter((c) => input.levels.includes(c.level)).map((c) => ({ schoolId, ...c })),
    });
    if (hasGroups) {
      await tx.group.createMany({ data: DEFAULT_GROUPS.map((g) => ({ schoolId, ...g })) });
    }
    await tx.feeType.createMany({ data: DEFAULT_FEE_TYPES.map((f) => ({ schoolId, ...f })) });
    await tx.smsTemplate.createMany({ data: DEFAULT_SMS_TEMPLATES.map((t) => ({ schoolId, ...t })) });
    await tx.leaveType.createMany({ data: DEFAULT_LEAVE_TYPES.map((l) => ({ schoolId, ...l })) });
    await tx.gradeScale.create({
      data: { schoolId, name: BD_GRADE_SCALE.name, isDefault: true, items: { create: BD_GRADE_SCALE.items } },
    });
    // The current session of each kind the school's levels need (a college-only school gets no
    // school session): school — this calendar year; college — July to June, the one running now.
    for (const type of sessionTypesFor(input.levels)) {
      const s = defaultSession(type, now);
      await tx.academicSession.create({ data: { schoolId, type, name: s.name, startDate: new Date(s.startDate), endDate: new Date(s.endDate), isCurrent: true } });
    }
    await tx.subscription.create({
      data: {
        schoolId,
        planId: input.planId,
        status: "TRIAL",
        startsAt: now,
        endsAt: new Date(now.getTime() + input.trialDays * 24 * 60 * 60_000),
      },
    });
    await tx.user.create({
      data: {
        schoolId,
        email: input.adminEmail,
        phone: input.adminPhone,
        passwordHash,
        mustChangePassword: true,
        roles: { create: { role: "ADMIN" } },
        staff: {
          create: {
            schoolId,
            nameEn: input.adminNameEn,
            nameBn: input.adminNameBn,
            designation: "Head Teacher",
            phone: input.adminPhone ?? input.phone ?? "",
            email: input.adminEmail,
          },
        },
      },
    });
    await tx.auditLog.create({
      data: {
        schoolId,
        userId: actorId,
        action: "CREATE",
        entity: "School",
        entityId: String(schoolId),
        after: { code: input.code, nameEn: input.nameEn, planId: input.planId, levels: input.levels },
      },
    });
    return school;
  });

  return {
    ok: true,
    schoolId: school.id,
    code: school.code,
    adminLogin: input.adminEmail ?? input.adminPhone ?? "",
    tempPassword,
  };
}

export type SchoolFilter = { q?: string; status?: SchoolStatus };

/** All schools, newest first, optionally searched (name, code, EIIN) and filtered by status. */
export function listSchools(filter: SchoolFilter = {}) {
  const q = filter.q?.trim();
  const where: P.SchoolWhereInput = {
    status: filter.status,
    OR: q
      ? [
          { code: { contains: q.toLowerCase() } },
          { nameBn: { contains: q } },
          { nameEn: { contains: q } },
          { eiin: { contains: q } },
        ]
      : undefined,
  };
  return db.school.findMany({
    where,
    orderBy: { createdAt: "desc" },
    take: 200,
    select: {
      id: true,
      code: true,
      nameBn: true,
      nameEn: true,
      status: true,
      isDemo: true,
      createdAt: true,
      _count: { select: { students: true } },
      subscriptions: {
        orderBy: { startsAt: "desc" },
        take: 1,
        select: { status: true, endsAt: true, plan: { select: { name: true } } },
      },
    },
  });
}

/** How many schools have each status (for the filter tabs). */
export async function countSchoolsByStatus(): Promise<Record<SchoolStatus | "ALL", number>> {
  const rows = await db.school.groupBy({ by: ["status"], _count: { _all: true } });
  const out = { ALL: 0, ACTIVE: 0, SUSPENDED: 0, CLOSED: 0 };
  for (const r of rows) {
    out[r.status] = r._count._all;
    out.ALL += r._count._all;
  }
  return out;
}

/** Everything the super admin's school page shows, or null for an unknown id. */
export async function getSchoolDetail(id: number) {
  const school = await db.school.findUnique({
    where: { id },
    include: {
      setting: { select: { smsCreditBalance: true, studentLoginFromOrder: true } },
      subscriptions: {
        orderBy: { startsAt: "desc" },
        include: {
          plan: { select: { name: true, price: true, billingCycle: true } },
          payments: {
            orderBy: { paidAt: "desc" },
            select: { id: true, amount: true, method: true, trxId: true, paidAt: true, note: true },
          },
        },
      },
      _count: { select: { students: true, staff: true, classes: true, users: true } },
    },
  });
  if (!school) return null;

  const [admins, history] = await Promise.all([
    db.user.findMany({
      where: { schoolId: id, roles: { some: { role: "ADMIN" } } },
      orderBy: { id: "asc" },
      select: {
        id: true,
        email: true,
        phone: true,
        isActive: true,
        mustChangePassword: true,
        lastLoginAt: true,
        staff: { select: { nameBn: true, nameEn: true } },
      },
    }),
    db.auditLog.findMany({
      where: { schoolId: id, entity: "School", entityId: String(id) },
      orderBy: { createdAt: "desc" },
      take: 20,
      select: { id: true, action: true, before: true, after: true, createdAt: true, user: { select: { email: true } } },
    }),
  ]);

  return {
    ...school,
    levels: school.levels as string[],
    subscriptions: school.subscriptions.map(({ payments, ...sub }) => ({
      ...sub,
      payments,
      paid: payments.reduce((sum, p) => sum.add(p.amount), new P.Decimal(0)),
    })),
    admins,
    history,
  };
}

export type SchoolDetail = NonNullable<Awaited<ReturnType<typeof getSchoolDetail>>>;

/**
 * Opens, suspends or closes a school, with the reason in the audit log.
 * Users of a non-ACTIVE school are logged out on their next click
 * (getSession() in dal.ts checks the status), and nothing is deleted.
 */
export async function setSchoolStatus(input: SchoolStatusInput, actorId: number) {
  const school = await db.school.findUnique({ where: { id: input.id }, select: { status: true } });
  if (!school) return { ok: false as const, error: "notFound" as const };
  if (school.status === input.status) return { ok: true as const, changed: false };

  await db.$transaction([
    db.school.update({ where: { id: input.id }, data: { status: input.status } }),
    db.auditLog.create({
      data: {
        schoolId: input.id,
        userId: actorId,
        action: "STATUS",
        entity: "School",
        entityId: String(input.id),
        before: { status: school.status },
        after: { status: input.status, reason: input.reason || null },
      },
    }),
  ]);
  return { ok: true as const, changed: true };
}

export function listActivePlans() {
  return db.plan.findMany({
    where: { isActive: true },
    orderBy: { price: "asc" },
    select: { id: true, name: true, price: true, billingCycle: true, maxStudents: true },
  });
}
