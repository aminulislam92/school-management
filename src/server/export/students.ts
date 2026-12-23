// The student list as an Excel file: the SAME students the list page shows for the
// same address (filters, search, and a teacher's own classes only) — but all of
// them, not one page, and with more columns.
import "server-only";
import type { Role } from "@prisma/client";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { toDhakaYmd } from "@/lib/dates";
import { audit } from "@/server/audit";
import type { SchoolDb } from "@/server/db/school-db";
import { EXPORT_LIMIT, exportStudents, listFilterOptions, listSessions, studentScope } from "@/server/students/list";
import { parseStudentListParams } from "@/server/students/list-query";
import type { XlsxColumn, XlsxInput } from "./xlsx";

type Params = Record<string, string | string[] | undefined>;

export async function studentsWorkbook(
  sdb: SchoolDb,
  school: { id: number; code: string; nameBn: string; nameEn: string },
  user: { id: number; roles: readonly Role[] },
  params: Params,
  now = new Date(),
) {
  const query = parseStudentListParams(params);
  const { sessions, viewingIds } = await listSessions(sdb, query.sessionId);
  const scope = await studentScope(sdb, user, viewingIds);
  const [{ rows, total, truncated }, options] = await Promise.all([exportStudents(sdb, query, scope, viewingIds), listFilterOptions(sdb, scope, viewingIds)]);

  const t = await getTranslations("studentExport");
  const f = await getTranslations("admissionForm");
  const s = await getTranslations("studentsPage.filters");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  const name = (x: { nameBn: string; nameEn: string }) => (bn ? x.nameBn : x.nameEn);

  // "What is in this file", in words, under the title.
  const filters = [
    `${s("session")}: ${query.sessionId ? (sessions.find((x) => x.id === query.sessionId)?.name ?? "—") : s("currentSession")}`,
    query.classId && `${s("class")}: ${name(options.classes.find((c) => c.id === query.classId) ?? { nameBn: "—", nameEn: "—" })}`,
    query.sectionId && `${s("section")}: ${options.sections.find((x) => x.id === query.sectionId)?.name ?? "—"}`,
    query.groupId && `${s("group")}: ${name(options.groups.find((g) => g.id === query.groupId) ?? { nameBn: "—", nameEn: "—" })}`,
    query.gender && `${s("gender")}: ${s(`genders.${query.gender}`)}`,
    `${s("status")}: ${s(`statuses.${query.status}`)}`,
    query.q && `${s("search")}: ${query.q}`,
  ].filter(Boolean);
  const subtitle = [
    filters.join(" · "),
    t("made", { count: total, when: format.dateTime(now, { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Dhaka" }) }),
    ...(truncated ? [t("truncated", { n: EXPORT_LIMIT })] : []),
  ];

  const columns: XlsxColumn[] = [
    { header: t("cols.studentId"), width: 12, kind: "text" },
    { header: t("cols.nameBn"), width: 24 },
    { header: t("cols.nameEn"), width: 24 },
    { header: t("cols.class"), width: 14 },
    { header: t("cols.section"), width: 9 },
    { header: t("cols.group"), width: 12 },
    { header: t("cols.roll"), width: 7, kind: "number" },
    { header: t("cols.session"), width: 10, kind: "text" },
    { header: t("cols.gender"), width: 9 },
    { header: t("cols.religion"), width: 10 },
    { header: t("cols.dateOfBirth"), width: 12, kind: "date" },
    { header: t("cols.bloodGroup"), width: 8 },
    { header: t("cols.birthRegNo"), width: 20, kind: "text" },
    { header: t("cols.guardian"), width: 22 },
    { header: t("cols.relation"), width: 10 },
    { header: t("cols.phone"), width: 14, kind: "text" },
    { header: t("cols.address"), width: 36 },
    { header: t("cols.admissionDate"), width: 12, kind: "date" },
    { header: t("cols.status"), width: 12 },
  ];
  const data = rows.map((e) => {
    const st = e.student;
    const g = st.guardians[0];
    return [
      st.studentCode,
      st.nameBn,
      st.nameEn,
      name(e.class),
      e.section.name,
      e.group ? name(e.group) : null,
      e.roll,
      e.session.name,
      f(`genders.${st.gender}`),
      f(`religions.${st.religion}`),
      st.dateOfBirth,
      st.bloodGroup ? st.bloodGroup.replace("_POS", "+").replace("_NEG", "−") : null,
      st.birthRegNo,
      g?.guardian.name ?? null,
      g ? f(`relations.${g.relation}`) : null,
      g?.guardian.phone ?? null,
      st.presentAddress?.replace(/\s*\n\s*/g, ", ") ?? null,
      st.admissionDate,
      s(`statuses.${st.status}`),
    ];
  });

  const table: XlsxInput = {
    sheetName: t("sheet"),
    title: t("title", { school: name(school) }),
    subtitle,
    columns,
    rows: data,
  };

  // Personal data left the system: note who took it and what.
  await audit(sdb, {
    schoolId: school.id, userId: user.id, action: "EXPORT", entity: "Student", entityId: "list",
    after: { rows: rows.length, filters: filters.join(" · "), format: params.format === "pdf" ? "PDF" : "Excel" },
  });

  return { table, fileName: `students-${school.code}-${toDhakaYmd(now)}` };
}
