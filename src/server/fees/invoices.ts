// Making invoices (US-6.4): the database side of src/server/services/fees.ts.
//   - previewInvoices: what would be made (nothing is written) — the page shows it first
//   - generateInvoices: plans again from the database (never trusts the preview) and writes
//   - runMonthlyInvoices: the 1st-of-the-month job for every active school
// Always called with `sdb` (one school). The job loops over schools with forSchool(id).
import "server-only";
import { schoolFeaturesAt } from "@/server/school/plan-access";
import { Prisma, type FeeFrequency } from "@prisma/client";
import { dateOnly, ymdOf } from "@/lib/dates";
import { db } from "@/lib/db";
import { amountText } from "@/lib/money";
import { audit } from "@/server/audit";
import { forSchool, type SchoolDb } from "@/server/db/school-db";
import { sessionTypeOf } from "@/server/academic/teachers";
import { invoiceKey, planInvoices, toPaisa, fromPaisa, type BillPeriod, type PlannedInvoice } from "@/server/services/fees";
import { notifyNewInvoices } from "@/server/notifications/portal-events";

/** What the admin asks for. Monthly: a range of months; one-time: a due date. */
export type InvoiceRequest = {
  sessionId: number;
  feeTypeId: number;
  classIds: number[];
  period: { kind: "MONTHLY"; from: string; to: string } | { kind: "ONE_TIME"; dueDate: string };
};

type Loaded = Awaited<ReturnType<typeof load>>;

async function load(sdb: SchoolDb, req: InvoiceRequest) {
  const [session, feeType] = await Promise.all([
    sdb.academicSession.findUnique({ where: { id: req.sessionId }, select: { id: true, name: true, type: true, startDate: true, endDate: true } }),
    sdb.feeType.findUnique({ where: { id: req.feeTypeId }, select: { id: true, nameBn: true, nameEn: true, frequency: true, isActive: true, lateFeeRule: { select: { dueDay: true, isActive: true } } } }),
  ]);
  if (!session || !feeType || !feeType.isActive) return null;
  // Only classes of this session's kind (school / college), and only active ones.
  const classes = await sdb.schoolClass.findMany({ where: { id: { in: req.classIds }, isActive: true }, select: { id: true, nameBn: true, nameEn: true, level: true } });
  const classIds = classes.filter((c) => sessionTypeOf(c.level) === session.type).map((c) => c.id);
  const [enrollments, amounts, existing] = await Promise.all([
    sdb.enrollment.findMany({
      where: { sessionId: session.id, classId: { in: classIds }, status: "ACTIVE", student: { status: "ACTIVE" } },
      orderBy: [{ classId: "asc" }, { sectionId: "asc" }, { roll: "asc" }],
      select: {
        id: true, classId: true, groupId: true, createdAt: true,
        student: { select: { admissionDate: true } },
        discounts: { where: { isActive: true }, select: { id: true, feeTypeId: true, type: true, value: true, reason: true } },
      },
    }),
    sdb.feeStructure.findMany({ where: { sessionId: session.id, feeTypeId: feeType.id, classId: { in: classIds } }, select: { classId: true, groupId: true, feeTypeId: true, amount: true } }),
    sdb.invoice.findMany({ where: { sessionId: session.id, feeTypeId: feeType.id, enrollment: { classId: { in: classIds } } }, select: { enrollmentId: true, feeTypeId: true, periodYear: true, periodMonth: true, examId: true } }),
  ]);
  return { session, feeType, classes: classes.filter((c) => classIds.includes(c.id)), enrollments, amounts, existing };
}

/** Plan from loaded data. `from` (monthly): nobody is billed for a month before it. */
function plan(d: NonNullable<Loaded>, period: InvoiceRequest["period"]) {
  const start = ymdOf(d.session.startDate);
  const floor = period.kind === "MONTHLY" ? `${period.from}-01` : start;
  const billPeriod: BillPeriod =
    period.kind === "MONTHLY"
      ? { kind: "MONTHLY", upTo: period.to, dueDay: d.feeType.lateFeeRule?.isActive ? d.feeType.lateFeeRule.dueDay : undefined }
      : { kind: "ONE_TIME", dueDate: period.dueDate };
  return planInvoices({
    session: { name: d.session.name, start, end: ymdOf(d.session.endDate) },
    feeType: { id: d.feeType.id, nameBn: d.feeType.nameBn, frequency: d.feeType.frequency },
    period: billPeriod,
    amounts: d.amounts.map((a) => ({ ...a, amount: amountText(a.amount) })),
    existing: new Set(d.existing.map(invoiceKey)),
    enrollments: d.enrollments.map((e) => {
      // Joined: the admission day (mid-year admission), never before the range asked for.
      const admitted = ymdOf(e.student.admissionDate);
      return {
        enrollmentId: e.id, classId: e.classId, groupId: e.groupId,
        joinedOn: admitted > floor ? admitted : floor,
        discounts: e.discounts.map((x) => ({ ...x, value: amountText(x.value) })),
      };
    }),
  });
}

export type InvoicePreview = {
  feeType: { nameBn: string; nameEn: string; frequency: FeeFrequency };
  session: string;
  count: number;
  total: string;
  already: number;
  noAmount: number;
  byClass: { classId: number; nameBn: string; nameEn: string; students: number; invoices: number; total: string; noAmount: number }[];
};

function summary(d: NonNullable<Loaded>, r: ReturnType<typeof plan>): InvoicePreview {
  const sum = (list: PlannedInvoice[]) => fromPaisa(list.reduce((s, i) => s + toPaisa(i.total), 0));
  const classOf = new Map(d.enrollments.map((e) => [e.id, e.classId]));
  return {
    feeType: { nameBn: d.feeType.nameBn, nameEn: d.feeType.nameEn, frequency: d.feeType.frequency },
    session: d.session.name,
    count: r.invoices.length,
    total: sum(r.invoices),
    already: r.already,
    noAmount: r.skipped.filter((s) => s.reason === "noAmount").length,
    byClass: d.classes.map((c) => {
      const mine = r.invoices.filter((i) => classOf.get(i.enrollmentId) === c.id);
      return {
        classId: c.id, nameBn: c.nameBn, nameEn: c.nameEn,
        students: d.enrollments.filter((e) => e.classId === c.id).length,
        invoices: mine.length, total: sum(mine),
        noAmount: r.skipped.filter((s) => s.reason === "noAmount" && classOf.get(s.enrollmentId) === c.id).length,
      };
    }),
  };
}

type Checked = { ok: true } | { ok: false; error: string };

function check(req: InvoiceRequest, d: Loaded, today: string): Checked {
  if (!d) return { ok: false, error: "feeType" };
  if (req.classIds.length === 0 || d.classes.length === 0) return { ok: false, error: "classes" };
  if (d.feeType.frequency === "EXAM") return { ok: false, error: "examLater" };
  if (d.feeType.frequency !== req.period.kind) return { ok: false, error: "frequency" };
  if (req.period.kind === "MONTHLY") {
    if (req.period.from > req.period.to) return { ok: false, error: "range" };
    if (req.period.to > today.slice(0, 7)) return { ok: false, error: "future" }; // no bills for months to come
  }
  return { ok: true };
}

export async function previewInvoices(sdb: SchoolDb, req: InvoiceRequest, today: string): Promise<({ ok: true } & InvoicePreview) | { ok: false; error: string }> {
  const d = await load(sdb, req);
  const c = check(req, d, today);
  if (!c.ok) return c;
  return { ok: true, ...summary(d!, plan(d!, req.period)) };
}

/** Write planned invoices with their lines. Each one alone: a clash (made meanwhile) is skipped, not fatal. */
async function write(sdb: SchoolDb, schoolId: number, sessionId: number, feeTypeId: number, invoices: PlannedInvoice[]) {
  let made = 0;
  for (const i of invoices) {
    try {
      await sdb.invoice.create({
        data: {
          schoolId, sessionId, enrollmentId: i.enrollmentId, feeTypeId, periodYear: i.periodYear, periodMonth: i.periodMonth, examId: i.examId,
          title: i.title, dueDate: dateOnly(i.dueDate), totalAmount: new Prisma.Decimal(i.total),
          // Nothing to pay (full free): already settled.
          status: toPaisa(i.total) === 0 ? "PAID" : "UNPAID",
          lines: { create: i.lines.map((l) => ({ type: l.type, description: l.description, amount: new Prisma.Decimal(l.amount) })) },
        },
      });
      made++;
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") continue; // the same month was made meanwhile
      throw e;
    }
  }
  return made;
}

export async function generateInvoices(sdb: SchoolDb, schoolId: number, req: InvoiceRequest, actorId: number, today: string): Promise<{ ok: true; made: number; total: string; already: number } | { ok: false; error: string }> {
  const d = await load(sdb, req);
  const c = check(req, d, today);
  if (!c.ok) return c;
  const r = plan(d!, req.period);
  const since = new Date();
  const made = await write(sdb, schoolId, d!.session.id, d!.feeType.id, r.invoices);
  const total = fromPaisa(r.invoices.reduce((s, i) => s + toPaisa(i.total), 0));
  if (made > 0) {
    await audit(sdb, {
      schoolId, userId: actorId, action: "GENERATE", entity: "Invoice", entityId: `${d!.feeType.nameEn} · ${d!.session.name}`,
      after: { period: req.period.kind === "MONTHLY" ? `${req.period.from}..${req.period.to}` : req.period.dueDate, classes: d!.classes.map((x) => x.nameEn).join(", "), invoices: made, total },
    });
    await notifyNewInvoices(sdb, schoolId, since); // T14.4: the families' bell
  }
  return { ok: true, made, total, already: r.already };
}

/**
 * The monthly job (1st of the month): for every active school, every current session and
 * every active monthly fee type, bill this month. It never bills a month before the first
 * one this school ever billed for that fee in that session (a school that starts using the
 * app in November isn't suddenly charged for January–October), except students who joined
 * later, from their admission month. Months missed in between (the job didn't run) are filled.
 */
export async function runMonthlyInvoices(today: string) {
  const schools = await db.school.findMany({ where: { status: "ACTIVE" }, select: { id: true, code: true } });
  const report: { school: string; made: number }[] = [];
  for (const school of schools) {
    if (!(await schoolFeaturesAt(school.id, new Date())).has("fees")) continue; // fees not in the school's plan (T6.6)
    const sdb = forSchool(school.id);
    const since = new Date();
    const [sessions, feeTypes, classes] = await Promise.all([
      sdb.academicSession.findMany({ where: { isCurrent: true }, select: { id: true, startDate: true, endDate: true } }),
      sdb.feeType.findMany({ where: { isActive: true, frequency: "MONTHLY" }, select: { id: true } }),
      sdb.schoolClass.findMany({ where: { isActive: true }, select: { id: true } }),
    ]);
    let made = 0;
    for (const s of sessions) {
      const month = today.slice(0, 7);
      if (month < ymdOf(s.startDate).slice(0, 7) || month > ymdOf(s.endDate).slice(0, 7)) continue;
      for (const f of feeTypes) {
        const first = await sdb.invoice.findFirst({ where: { sessionId: s.id, feeTypeId: f.id, periodYear: { not: null } }, orderBy: [{ periodYear: "asc" }, { periodMonth: "asc" }], select: { periodYear: true, periodMonth: true } });
        const from = first ? `${first.periodYear}-${String(first.periodMonth).padStart(2, "0")}` : month;
        const req: InvoiceRequest = { sessionId: s.id, feeTypeId: f.id, classIds: classes.map((c) => c.id), period: { kind: "MONTHLY", from, to: month } };
        const d = await load(sdb, req);
        if (!d || d.classes.length === 0) continue;
        const r = plan(d, req.period);
        const n = await write(sdb, school.id, s.id, f.id, r.invoices);
        if (n > 0) {
          await audit(sdb, { schoolId: school.id, userId: null, action: "GENERATE", entity: "Invoice", entityId: `${d.feeType.nameEn} · ${d.session.name}`, after: { period: `${from}..${month}`, by: "monthly job", invoices: n } });
        }
        made += n;
      }
    }
    if (made > 0) await notifyNewInvoices(sdb, school.id, since); // T14.4: the families' bell
    report.push({ school: school.code, made });
  }
  return report;
}

// ── Months in advance (paid at the office before they come) ────────────

export type AdvanceMonth = { key: string; month: string; invoice: PlannedInvoice };
export type AdvanceFee = { feeTypeId: number; nameBn: string; nameEn: string; months: AdvanceMonth[] };

const nextYm = (ym: string) => {
  const [y, m] = [Number(ym.slice(0, 4)), Number(ym.slice(5, 7))];
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
};

/**
 * What the office could bill this enrollment in advance: every active monthly fee's months after
 * `month` up to the end of its session, not billed yet, at the class's amount less the student's
 * discount (the same plan as the monthly job). Nothing for a session already over.
 * The key "feeTypeId:YYYY-MM" is what the collection form sends back.
 */
export async function advanceMonths(sdb: SchoolDb, enrollmentId: number, month: string): Promise<AdvanceFee[]> {
  const e = await sdb.enrollment.findUnique({
    where: { id: enrollmentId },
    select: { id: true, status: true, classId: true, session: { select: { id: true, startDate: true, endDate: true } }, student: { select: { status: true } } },
  });
  if (!e || e.status !== "ACTIVE" || e.student.status !== "ACTIVE") return [];
  const start = ymdOf(e.session.startDate).slice(0, 7);
  const end = ymdOf(e.session.endDate).slice(0, 7);
  const from = nextYm(month) > start ? nextYm(month) : start;
  if (from > end) return [];
  const feeTypes = await sdb.feeType.findMany({ where: { isActive: true, frequency: "MONTHLY" }, orderBy: { id: "asc" }, select: { id: true } });
  const out: AdvanceFee[] = [];
  for (const f of feeTypes) {
    const period = { kind: "MONTHLY" as const, from, to: end };
    const d = await load(sdb, { sessionId: e.session.id, feeTypeId: f.id, classIds: [e.classId], period });
    if (!d) continue;
    const mine = plan({ ...d, enrollments: d.enrollments.filter((x) => x.id === e.id) }, period).invoices;
    const months = mine
      .filter((i) => i.periodYear != null && i.periodMonth != null && toPaisa(i.total) > 0)
      .map((i) => {
        const ym = `${i.periodYear}-${String(i.periodMonth).padStart(2, "0")}`;
        return { key: `${f.id}:${ym}`, month: ym, invoice: i };
      });
    if (months.length) out.push({ feeTypeId: f.id, nameBn: d.feeType.nameBn, nameEn: d.feeType.nameEn, months });
  }
  return out;
}
