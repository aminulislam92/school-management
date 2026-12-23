// More lists as Excel / PDF (US-10.2, T5.19), each from the same address and the same query
// as its page, so the file matches the screen:
//   audit-log        /admin/audit-logs?entity=&action=&user=&from=&to=&q=
//   sms-log          /admin/sms/logs?purpose=&status=&q=&month=
//   guardians        /admin/guardians?q=
//   staff            /admin/staff?show=&q=
//   attendance-month /admin/attendance/report?section=&month=  (only sections this user may see)
//   staff-attendance /admin/staff/attendance?view=month&month=
//   admission-applications /admin/admission/<id>/applications?class=&status=&q=  (+ circular=<id>)
// Lists of people note in the audit log that personal data left the system, like students.
import "server-only";
import type { Role } from "@prisma/client";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { dateOnly, toDhakaYmd } from "@/lib/dates";
import { audit } from "@/server/audit";
import { allApplications, parseApplicationParams } from "@/server/admission/applications";
import { readSubjectIds, subjectLines, subjectNames } from "@/server/admission/application-subjects";
import { feeWord } from "@/server/admission/payments";
import { auditLogAll } from "@/server/audit-log/audit-log";
import { changeText, parseAuditParams } from "@/server/audit-log/audit-query";
import { monthReport, reportSections } from "@/server/attendance/report";
import type { SchoolDb } from "@/server/db/school-db";
import { allGuardians } from "@/server/guardians/guardians";
import { parseGuardianListParams } from "@/server/guardians/guardian-schema";
import { isYm } from "@/server/services/attendance";
import { parseLogParams } from "@/server/sms/log-query";
import { smsLogAll } from "@/server/sms/school-sms";
import { staffAttendanceMonth } from "@/server/staff/attendance";
import { leaveBalanceSheet, leaveRegisterOf } from "@/server/staff/leave";
import { can } from "@/server/auth/permissions";
import { listStaff, staffCategoryParam, type StaffListFilter } from "@/server/staff/staff";
import { retirementOn } from "@/server/services/staff-service";
import type { XlsxCell, XlsxColumn, XlsxInput } from "./xlsx";

type Params = Record<string, string | string[] | undefined>;
type School = { id: number; code: string; nameBn: string; nameEn: string };
type User = { id: number; roles: readonly Role[] };
type Built = { table: XlsxInput; fileName: string } | null;

/** Most rows a list file holds (the audit log has its own limit). */
export const LIST_EXPORT_MAX = 5000;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

async function common(now: Date) {
  const t = await getTranslations("exportFiles");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  const name = (x: { nameBn: string | null; nameEn: string }) => (bn ? x.nameBn || x.nameEn : x.nameEn);
  const when = (d: Date) => format.dateTime(d, { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Dhaka" });
  const month = (ym: string) => format.dateTime(dateOnly(`${ym}-01`), { month: "long", year: "numeric", timeZone: "UTC" });
  const made = t("made", { when: when(now) });
  return { t, bn, name, when, month, made };
}
/** "2026-11-06 14:05" (Dhaka) — sorts right in Excel, the same in both languages. */
const stamp = (d: Date) => `${toDhakaYmd(d)} ${d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Dhaka" })}`;

// ── Audit log ──────────────────────────────────────────────────────────

export async function auditLogWorkbook(sdb: SchoolDb, school: School, _user: User, params: Params, now = new Date()): Promise<Built> {
  const { t, name, made } = await common(now);
  const ta = await getTranslations("auditLog");
  const q = parseAuditParams(params);
  const { rows, more } = await auditLogAll(sdb, school.id, q);
  const label = (group: "entities" | "actions", key: string) => (ta.has(`${group}.${key}`) ? ta(`${group}.${key}`) : key);
  const filters = [
    q.entity && `${ta("entity")}: ${label("entities", q.entity)}`,
    q.action && `${ta("action")}: ${label("actions", q.action)}`,
    q.from && `${ta("from")}: ${q.from}`,
    q.to && `${ta("to")}: ${q.to}`,
    q.q && `${ta("entityId")}: ${q.q}`,
  ].filter(Boolean);
  const who = (r: (typeof rows)[number]) => (!r.by ? ta("system") : r.by.platform ? ta("platform") : name(r.by));
  return {
    table: {
      sheetName: ta("title"),
      title: `${name(school)} — ${ta("title")}`,
      subtitle: [
        ...(filters.length ? [filters.join(" · ")] : []),
        t("count", { n: rows.length }),
        ...(more ? [t("more", { n: rows.length })] : []),
        made,
      ],
      columns: [
        { header: ta("when"), width: 16, kind: "text" },
        { header: ta("who"), width: 20 },
        { header: ta("action"), width: 16 },
        { header: ta("entity"), width: 16 },
        { header: ta("entityId"), width: 10, kind: "text" },
        { header: ta("changes"), width: 70 },
      ],
      rows: rows.map((r) => [stamp(r.createdAt), who(r), label("actions", r.action), label("entities", r.entity), r.entityId, changeText(r.before, r.after)]),
    },
    fileName: `${school.code}-audit-log-${toDhakaYmd(now)}`,
  };
}

// ── SMS log ────────────────────────────────────────────────────────────

export async function smsLogWorkbook(sdb: SchoolDb, school: School, _user: User, params: Params, now = new Date()): Promise<Built> {
  const { t, name, month, made } = await common(now);
  const tl = await getTranslations("smsLogs");
  const ts = await getTranslations("smsStatus");
  const tp = await getTranslations("smsPurpose");
  const q = parseLogParams(params);
  const { rows, more } = await smsLogAll(sdb, q, LIST_EXPORT_MAX);
  const filters = [q.purpose && tp(q.purpose), q.status && ts(q.status), q.phone, q.month && month(q.month)].filter(Boolean);
  return {
    table: {
      sheetName: t("sms.title"),
      title: `${name(school)} — ${t("sms.title")}`,
      subtitle: [
        ...(filters.length ? [filters.join(" · ")] : []),
        t("sms.line", { n: rows.length, credits: rows.reduce((s, r) => s + r.credits, 0) }),
        ...(more ? [t("more", { n: rows.length })] : []),
        made,
      ],
      columns: [
        { header: t("sms.when"), width: 16, kind: "text" },
        { header: t("sms.to"), width: 13, kind: "text" },
        { header: tl("purpose"), width: 13 },
        { header: tl("status"), width: 10 },
        { header: t("sms.credits"), width: 7, kind: "number" },
        { header: t("sms.text"), width: 60 },
        { header: t("sms.sentAt"), width: 16, kind: "text" },
        { header: t("sms.problem"), width: 24 },
      ],
      rows: rows.map((r) => [stamp(r.createdAt), r.to, tp(r.purpose), ts(r.status), r.credits, r.body, r.deliveredAt ? stamp(r.deliveredAt) : r.sentAt ? stamp(r.sentAt) : null, r.error]),
    },
    fileName: `${school.code}-sms-log${q.month ? `-${q.month}` : ""}-${toDhakaYmd(now)}`,
  };
}

// ── Guardians ──────────────────────────────────────────────────────────

export async function guardiansWorkbook(sdb: SchoolDb, school: School, user: User, params: Params, now = new Date()): Promise<Built> {
  const { t, name, made } = await common(now);
  const ta = await getTranslations("admissionForm");
  const query = parseGuardianListParams(params);
  const { rows, more } = await allGuardians(sdb, query, LIST_EXPORT_MAX);
  const table: XlsxInput = {
    sheetName: t("guardians.title"),
    title: `${name(school)} — ${t("guardians.title")}`,
    subtitle: [...(query.q ? [`${t("search")}: ${query.q}`] : []), t("count", { n: rows.length }), ...(more ? [t("more", { n: rows.length })] : []), made],
    columns: [
      { header: t("guardians.name"), width: 22 },
      { header: t("guardians.phone"), width: 13, kind: "text" },
      { header: t("guardians.occupation"), width: 16 },
      { header: t("guardians.children"), width: 60 },
      { header: t("guardians.login"), width: 10 },
    ],
    rows: rows.map((g) => [
      g.name, g.phone, g.occupation,
      g.students.map((s) => `${name(s.student)} (${s.student.studentCode}, ${ta(`relations.${s.relation}`)}${s.isPrimary ? `, ${t("guardians.primary")}` : ""})`).join("; "),
      g.userId ? t("yes") : t("no"),
    ]),
  };
  await audit(sdb, { schoolId: school.id, userId: user.id, action: "EXPORT", entity: "Guardian", entityId: "list", after: { rows: rows.length, search: query.q || null, format: params.format === "pdf" ? "PDF" : "Excel" } });
  return { table, fileName: `${school.code}-guardians-${toDhakaYmd(now)}` };
}

// ── Staff ──────────────────────────────────────────────────────────────

const SHOWS = ["active", "inactive", "all"] as const;

export async function staffWorkbook(sdb: SchoolDb, school: School, user: User, params: Params, now = new Date()): Promise<Built> {
  const { t, name, made } = await common(now);
  const tr = await getTranslations("roles");
  const tp = await getTranslations("staffPage");
  const show = (SHOWS as readonly string[]).includes(one(params.show)) ? (one(params.show) as StaffListFilter["show"]) : "active";
  const q = one(params.q).trim().slice(0, 60);
  const category = staffCategoryParam(one(params.category));
  const [list, extra] = await Promise.all([
    listStaff(sdb, { q, show, category }),
    sdb.staff.findMany({
      where: { ...(show === "all" ? {} : { isActive: show === "active" }), ...(category ? { category } : {}) },
      select: {
        id: true, email: true, joiningDate: true, qualification: true, indexNo: true,
        // T11.6: the profile (Excel only; no NID, TIN or bank account number in a file)
        category: true, fatherName: true, dateOfBirth: true, gender: true, bloodGroup: true, employmentType: true, firstJoiningDate: true, retirementDate: true,
        mainSubject: { select: { nameBn: true, nameEn: true } }, mpo: true, mpoDate: true, ntrcaRegNo: true, ntrcaYear: true, bankName: true, bankBranch: true,
        educations: { orderBy: [{ year: "desc" }, { id: "desc" }], take: 1, select: { exam: true, year: true } },
        _count: { select: { trainings: true } },
      },
    }),
  ]);
  const more = new Map(extra.map((x) => [x.id, x]));
  const wide = params.format !== "pdf"; // a PDF page can't hold them all
  const tf = await getTranslations("staffProfile");
  const ymd = (d: Date | null) => (d ? toDhakaYmd(d) : null);
  const BLOOD: Record<string, string> = { A_POS: "A+", A_NEG: "A−", B_POS: "B+", B_NEG: "B−", AB_POS: "AB+", AB_NEG: "AB−", O_POS: "O+", O_NEG: "O−" };
  const table: XlsxInput = {
    sheetName: t("staff.title"),
    title: `${name(school)} — ${t("staff.title")}`,
    subtitle: [[tp(`shows.${show}`), category && tp(`categories.${category}`), q].filter(Boolean).join(" · "), t("count", { n: list.length }), made],
    columns: [
      { header: t("staff.name"), width: 24 },
      { header: t("staff.designation"), width: 18 },
      { header: t("staff.phone"), width: 13, kind: "text" },
      { header: t("staff.email"), width: 22 },
      { header: t("staff.joining"), width: 12, kind: "date" },
      { header: t("staff.qualification"), width: 18 },
      { header: t("staff.indexNo"), width: 11, kind: "text" },
      { header: t("staff.roles"), width: 24 },
      { header: t("staff.status"), width: 10 },
      ...(wide
        ? ([
            { header: t("staff.category"), width: 10 },
            { header: tf("f.employmentType"), width: 11 },
            { header: tf("f.fatherName"), width: 20 },
            { header: tf("f.dateOfBirth"), width: 12, kind: "date" },
            { header: tf("f.gender"), width: 8 },
            { header: tf("f.bloodGroup"), width: 7 },
            { header: tf("f.firstJoiningDate"), width: 12, kind: "date" },
            { header: tf("retirement"), width: 12, kind: "date" },
            { header: tf("f.mainSubjectId"), width: 16 },
            { header: tf("f.mpoDate"), width: 12, kind: "date" },
            { header: tf("f.ntrcaRegNo"), width: 14, kind: "text" },
            { header: tf("f.ntrcaYear"), width: 8, kind: "number" },
            { header: t("staff.lastExam"), width: 16 },
            { header: t("staff.trainings"), width: 8, kind: "number" },
            { header: tf("f.bankName"), width: 16 },
            { header: tf("f.bankBranch"), width: 14 },
          ] satisfies XlsxColumn[])
        : []),
    ],
    rows: list.map((s): XlsxCell[] => {
      const x = more.get(s.id);
      return [
        name(s), s.designation, s.phone, x?.email ?? null, x?.joiningDate ?? null, x?.qualification ?? null, x?.indexNo ?? null,
        s.user ? s.user.roles.map((r) => tr(r.role)).join(", ") || t("yes") : t("staff.noLogin"),
        s.isActive ? t("staff.active") : t("staff.inactive"),
        ...(wide && x
          ? [
              tf(`category.${x.category}`), x.employmentType ? tf(`employment.${x.employmentType}`) : null, x.fatherName,
              x.dateOfBirth, x.gender ? tf(`genders.${x.gender}`) : null, x.bloodGroup ? BLOOD[x.bloodGroup] : null, x.firstJoiningDate,
              (() => { const r = retirementOn(ymd(x.dateOfBirth), ymd(x.retirementDate)); return r ? dateOnly(r) : null; })(),
              x.mainSubject ? name(x.mainSubject) : null, x.mpo ? x.mpoDate : null, x.ntrcaRegNo, x.ntrcaYear,
              x.educations[0] ? `${x.educations[0].exam} (${x.educations[0].year})` : null, x._count.trainings || null, x.bankName, x.bankBranch,
            ]
          : wide ? Array<XlsxCell>(16).fill(null) : []),
      ];
    }),
  };
  await audit(sdb, { schoolId: school.id, userId: user.id, action: "EXPORT", entity: "Staff", entityId: "list", after: { rows: list.length, show, search: q || null, format: params.format === "pdf" ? "PDF" : "Excel" } });
  return { table, fileName: `${school.code}-staff-${toDhakaYmd(now)}` };
}

// ── Monthly attendance ─────────────────────────────────────────────────

/** Day columns: 1 … 31, then the totals. Off days show "·", days not taken stay empty. */
function monthColumns(days: { date: string }[], t: Awaited<ReturnType<typeof getTranslations<"exportFiles">>>, number: (n: number) => string): XlsxColumn[] {
  return [
    ...days.map((d) => ({ header: number(Number(d.date.slice(8))), width: 3.2 })),
    { header: t("attendance.present"), width: 6, kind: "number" as const },
    { header: t("attendance.late"), width: 6, kind: "number" as const },
    { header: t("attendance.absent"), width: 6, kind: "number" as const },
    { header: t("attendance.leave"), width: 6, kind: "number" as const },
    { header: t("attendance.rate"), width: 6, kind: "number" as const },
  ];
}

export async function attendanceMonthWorkbook(sdb: SchoolDb, school: School, user: User, params: Params, now = new Date()): Promise<Built> {
  const { t, bn, name, month, made } = await common(now);
  const tsh = await getTranslations("staffAttendance.short");
  const format = await getFormatter();
  const today = toDhakaYmd(now);
  const sections = await reportSections(sdb, user); // a class teacher: only their own sections
  const section = sections.find((s) => s.id === Number(one(params.section)));
  if (!section) return null;
  const raw = one(params.month);
  const ym = isYm(raw) && raw <= today.slice(0, 7) ? raw : today.slice(0, 7);
  const r = await monthReport(sdb, section, ym, today);
  const label = `${bn ? section.class.nameBn : section.class.nameEn} (${section.name})`;
  return {
    table: {
      sheetName: `${section.class.nameEn} ${section.name} ${ym}`,
      title: `${name(school)} — ${t("attendance.title", { section: label, month: month(ym) })}`,
      subtitle: [t("attendance.line", { days: r.taughtDays, n: r.rows.length, rate: r.overall.rate ?? 0 }), t("attendance.legend"), made],
      columns: [
        { header: t("attendance.roll"), width: 5, kind: "number" },
        { header: t("attendance.name"), width: 20 },
        ...monthColumns(r.days, t, (n) => format.number(n)),
      ],
      rows: r.rows.map((row) => [
        row.roll,
        name(row) + (row.left ? ` (${t("attendance.left")})` : ""),
        ...row.statuses.map((s, i) => (s ? tsh(s) : r.days[i].off || r.days[i].outside ? "·" : null)),
        row.tally.present, row.tally.late, row.tally.absent, row.tally.leave, row.tally.rate,
      ]),
    },
    fileName: `${school.code}-attendance-${section.class.nameEn}-${section.name}-${ym}`.replace(/[^\w.-]+/g, "-"),
  };
}

export async function staffAttendanceWorkbook(sdb: SchoolDb, school: School, _user: User, params: Params, now = new Date()): Promise<Built> {
  const { t, name, month, made } = await common(now);
  const tsh = await getTranslations("staffAttendance.short");
  const format = await getFormatter();
  const today = toDhakaYmd(now);
  const raw = one(params.month);
  const ym = isYm(raw) && raw <= today.slice(0, 7) ? raw : today.slice(0, 7);
  const r = await staffAttendanceMonth(sdb, ym, today);
  return {
    table: {
      sheetName: ym,
      title: `${name(school)} — ${t("staffAttendance.title", { month: month(ym) })}`,
      subtitle: [t("count", { n: r.staff.length }), t("attendance.legend"), made],
      columns: [
        { header: t("attendance.name"), width: 20 },
        { header: t("staff.designation"), width: 12 },
        ...monthColumns(r.days, t, (n) => format.number(n)),
      ],
      rows: r.staff.map((s) => [
        name(s), s.designation,
        ...s.statuses.map((st, i) => (st ? tsh(st) : r.days[i].off ? "·" : null)),
        s.tally.present, s.tally.late, s.tally.absent, s.tally.leave, s.tally.rate,
      ]),
    },
    fileName: `${school.code}-staff-attendance-${ym}`,
  };
}

// ── Staff leave balances (T8) ──────────────────────────────────────────

/** One line per staff member: approved days of each leave type in the year (of the quota). */
export async function leaveBalancesWorkbook(sdb: SchoolDb, school: School, _user: User, params: Params, now = new Date()): Promise<Built> {
  const { t, name, made } = await common(now);
  const tl = await getTranslations("leave");
  const thisYear = Number(toDhakaYmd(now).slice(0, 4));
  const raw = Number(one(params.year));
  const year = Number.isInteger(raw) && raw >= 2000 && raw <= thisYear + 1 ? raw : thisYear;
  const r = await leaveBalanceSheet(sdb, year);
  return {
    table: {
      sheetName: String(year),
      title: `${name(school)} — ${tl("balancesTitle")} ${year}`,
      subtitle: [t("count", { n: r.staff.length }), tl("balancesExcelHint"), made],
      columns: [
        { header: tl("staff"), width: 22 },
        { header: t("staff.designation"), width: 14 },
        ...r.types.map((ty) => ({ header: ty.daysPerYear === null ? name(ty) : `${name(ty)} (${ty.daysPerYear})`, width: 12 })),
        { header: tl("totalTaken"), width: 10 },
      ],
      rows: r.staff.map((s) => [name(s), s.designation, ...s.balances.map((b) => b.taken), s.taken]),
    },
    fileName: `${school.code}-leave-${year}`,
  };
}

/**
 * One staff member's register (T8.7, ?staff=&year=): a line per month — the dates, then per
 * kind of leave due / taken / left (no limit: taken / so far), who approved. The admin may
 * download anyone's, a staff member only their own.
 */
export async function leaveRegisterWorkbook(sdb: SchoolDb, school: School, user: User, params: Params, now = new Date()): Promise<Built> {
  const { bn, name, made } = await common(now);
  const tl = await getTranslations("leave");
  const format = await getFormatter();
  const thisYear = Number(toDhakaYmd(now).slice(0, 4));
  const rawYear = Number(one(params.year));
  const year = Number.isInteger(rawYear) && rawYear >= 2000 && rawYear <= thisYear + 1 ? rawYear : thisYear;
  const staffId = Number(one(params.staff));
  if (!Number.isInteger(staffId) || staffId <= 0) return null;
  const r = await leaveRegisterOf(sdb, staffId, year);
  if (!r || (!can(user.roles, "leave.approve") && r.staff.userId !== user.id)) return null;
  const typeName = (ty: { nameBn: string; nameEn: string }) => (bn ? ty.nameBn : ty.nameEn);
  const typeById = new Map(r.types.map((ty) => [ty.id, ty]));
  const day = (ymd: string) => format.dateTime(dateOnly(ymd), { day: "numeric", month: "short", timeZone: "UTC" });
  const cells = (row: typeof r.total) => row.flatMap((c) => (c.start === null ? [c.taken, c.total] : [c.start, c.taken, c.left]));
  const details = [
    `${tl("reg.name")}: ${name(r.staff)}`, `${tl("reg.designation")}: ${r.staff.designation}`,
    ...(r.staff.grade ? [`${tl("reg.grade")}: ${r.staff.grade}`] : []), ...(r.staff.indexNo ? [`${tl("reg.indexNo")}: ${r.staff.indexNo}`] : []),
    ...(r.staff.joiningDate ? [`${tl("reg.joining")}: ${format.dateTime(dateOnly(r.staff.joiningDate), { dateStyle: "long", timeZone: "UTC" })}`] : []),
  ];
  return {
    table: {
      sheetName: `${r.staff.nameEn} ${year}`,
      title: `${name(school)} — ${tl("reg.title")} ${year}`,
      subtitle: [details.join(" · "), tl("reg.legend"), made],
      columns: [
        { header: tl("reg.month"), width: 11 },
        { header: tl("reg.dates"), width: 30 },
        ...r.types.flatMap((ty) =>
          ty.daysPerYear === null
            ? [{ header: `${typeName(ty)}: ${tl("reg.taken")}`, width: 9 }, { header: `${typeName(ty)}: ${tl("reg.soFar")}`, width: 9 }]
            : [{ header: `${typeName(ty)} (${ty.daysPerYear}): ${tl("reg.due")}`, width: 9 }, { header: tl("reg.taken"), width: 7 }, { header: tl("reg.left"), width: 7 }],
        ),
        { header: tl("reg.approvedBy"), width: 16 },
        { header: tl("reg.sign"), width: 12 },
      ],
      rows: [
        [tl("reg.opening"), Object.values(r.openingNotes)[0] ?? "", ...cells(r.opening), null, null],
        ...r.months.map((m) => [
          format.dateTime(dateOnly(`${m.ym}-01`), { month: "long", timeZone: "UTC" }),
          m.lines.map((l) => `${l.from === l.to ? day(l.from) : `${day(l.from)}–${day(l.to)}`} (${typeName(typeById.get(l.typeId)!)}, ${l.days})`).join("; ") || null,
          ...cells(m.cells),
          [...new Set(m.lines.map((l) => r.deciders[l.id]).filter(Boolean).map((d) => name(d!)))].join(", ") || null,
          null,
        ]),
        [tl("reg.total"), null, ...cells(r.total), null, null],
      ],
    },
    fileName: `${school.code}-leave-register-${r.staff.nameEn}-${year}`.replace(/[^\w.-]+/g, "-"),
  };
}

// ── Online admission applications (T6.9) ───────────────────────────────

export async function admissionApplicationsWorkbook(sdb: SchoolDb, school: School, user: User, params: Params, now = new Date()): Promise<Built> {
  const { t, name, made } = await common(now);
  const ta = await getTranslations("onlineAdmission");
  const tf = await getTranslations("admissionForm");
  const tp = await getTranslations("apply");
  const circularId = Number(one(params.circular));
  if (!Number.isInteger(circularId) || circularId <= 0) return null;
  const c = await sdb.admissionCircular.findUnique({ where: { id: circularId }, select: { id: true, title: true, seats: { select: { id: true, class: { select: { nameBn: true, nameEn: true } } } } } });
  if (!c) return null;
  const f = parseApplicationParams(params);
  const { rows, more } = await allApplications(sdb, c.id, f, LIST_EXPORT_MAX);
  const seat = c.seats.find((s) => s.id === f.seatId);
  // T10.10: the subjects by code and name, in the file's language
  const bnFile = (await getLocale()) === "bn";
  const subjectNamesMap = await subjectNames(sdb, rows.flatMap((a) => [...readSubjectIds(a.electiveSubjectIds), ...(a.optionalSubjectId ? [a.optionalSubjectId] : [])]));
  const table: XlsxInput = {
    sheetName: ta("applicationsTitle"),
    title: `${name(school)} — ${c.title}`,
    subtitle: [
      ...(seat ? [`${ta("class")}: ${name(seat.class)}`] : []),
      ...(f.status ? [`${ta("status")}: ${ta(`statuses.${f.status}`)}`] : []),
      ...(f.q ? [`${t("search")}: ${f.q}`] : []),
      t("count", { n: rows.length }), ...(more ? [t("more", { n: rows.length })] : []), made,
    ],
    columns: [
      { header: ta("appNo"), width: 11, kind: "text" },
      { header: tf("nameBn"), width: 22 },
      { header: tf("nameEn"), width: 22 },
      { header: ta("class"), width: 12 },
      { header: tf("dateOfBirth"), width: 12, kind: "text" },
      { header: tf("gender"), width: 8 },
      { header: tf("religion"), width: 10 },
      { header: tf("birthRegNo"), width: 20, kind: "text" },
      { header: ta("fatherName"), width: 20 },
      { header: ta("motherName"), width: 20 },
      { header: ta("phone"), width: 13, kind: "text" },
      { header: ta("address"), width: 34 },
      { header: ta("prevSchool"), width: 22 },
      { header: ta("group"), width: 12 },
      { header: tp("fields.electiveSubjectIds"), width: 24 },
      { header: tp("fields.optionalSubjectId"), width: 16 },
      { header: ta("sscBoard"), width: 12 },
      { header: ta("sscRoll"), width: 10, kind: "text" },
      { header: ta("sscRegNo"), width: 13, kind: "text" },
      { header: ta("sscYear"), width: 8, kind: "text" },
      { header: ta("sscGpa"), width: 8, kind: "text" },
      { header: ta("status"), width: 12 },
      { header: ta("feeState"), width: 14 },
      { header: ta("appliedOn"), width: 16, kind: "text" },
    ],
    rows: rows.map((a) => [
      a.appNo, a.nameBn, a.nameEn, name(a.seat.class), toDhakaYmd(a.dateOfBirth), tf(`genders.${a.gender}`), tf(`religions.${a.religion}`), a.birthRegNo,
      a.fatherName, a.motherName, a.phone, a.address, [a.prevSchool, a.prevClass].filter(Boolean).join(", "),
      a.group ? name(a.group) : "", subjectLines(a, subjectNamesMap, bnFile)?.main ?? "", subjectLines(a, subjectNamesMap, bnFile)?.fourth ?? "", a.sscBoard ? tp(`boards.${a.sscBoard}`) : "", a.sscRoll ?? "", a.sscRegNo ?? "", a.sscYear ? String(a.sscYear) : "", a.sscGpa ? a.sscGpa.toFixed(2) : "",
      ta(`statuses.${a.status}`), ta(`feeStates.${feeWord(a)}`), stamp(a.createdAt),
    ]),
  };
  await audit(sdb, { schoolId: school.id, userId: user.id, action: "EXPORT", entity: "AdmissionApplication", entityId: c.id, after: { rows: rows.length, format: params.format === "pdf" ? "PDF" : "Excel" } });
  return { table, fileName: `${school.code}-admission-${c.id}-${toDhakaYmd(now)}` };
}
