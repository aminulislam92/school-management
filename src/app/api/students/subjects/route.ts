// GET /api/students/subjects?class=3&section=12&group=1&q=… — the subject list as Excel, with the
// same filters as /admin/students/subjects (✓ main, ৪র্থ the 4th, religion, problems) and the totals row.
// Anyone who may see the section's students (teachers: their own classes / sections).
import ExcelJS from "exceljs";
import { getLocale, getTranslations } from "next-intl/server";
import { getCurrentSchool } from "@/lib/tenant";
import { getCurrentUser } from "@/server/auth/dal";
import { can } from "@/server/auth/permissions";
import { forSchool } from "@/server/db/school-db";
import { subjectFilterFor, subjectListTitle } from "@/server/students/subject-filter";
import { subjectTable } from "@/server/students/subject-list";

const plain = (text: string, status: number) => new Response(text, { status, headers: { "Content-Type": "text/plain; charset=utf-8" } });

export async function GET(request: Request) {
  const school = await getCurrentSchool();
  if (!school) return plain("Not found", 404);
  const user = await getCurrentUser();
  if (!user || user.mustChangePassword) return plain("Please log in", 401);
  if (!can(user.roles, "student.read")) return plain("Forbidden", 403);
  const sdb = forSchool(school.id);
  const { viewingIds, filter } = await subjectFilterFor(sdb, user, Object.fromEntries(new URL(request.url).searchParams));
  const data = filter ? await subjectTable(sdb, filter, viewingIds) : null;
  if (!data) return plain("Not found", 404);

  const t = await getTranslations("subjectList");
  const bn = (await getLocale()) === "bn";
  const name = (x: { nameBn: string; nameEn: string }) => (bn ? x.nameBn : x.nameEn);
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(t("sheet"));
  ws.addRow([`${t("title")} — ${await subjectListTitle(sdb, data, filter!, bn)}`]).font = { bold: true, size: 13 };
  const header = ws.addRow([t("section"), t("roll"), t("studentId"), t("student"), t("group"), ...data.columns.map((c) => `${c.code}\n${name(c)}`), ...(data.hasReligion ? [t("religion")] : []), t("problemsTitle")]);
  header.font = { bold: true };
  header.alignment = { wrapText: true, vertical: "top", horizontal: "center" };
  header.height = 42;
  for (const s of data.students) {
    const row = ws.addRow([
      s.section, s.roll, s.studentCode, name(s), s.group ? name(s.group) : "",
      ...data.columns.map((c) => (s.cells[c.key]?.kind === "fourth" ? t("fourth") : s.cells[c.key] ? "✓" : "")),
      ...(data.hasReligion ? [s.religion?.kind === "religion" ? name(s.religion) : "—"] : []),
      s.problems.map((p) => t(`problems.${p.code}`, { n: p.n ?? 0, subject: p.subject ?? "" })).join("; "),
    ]);
    if (s.problems.length) row.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFDECEC" } };
  }
  const total = ws.addRow(["", "", "", t("total"), "", ...data.columns.map((c) => data.totals[c.key].main + data.totals[c.key].fourth), ...(data.hasReligion ? [data.religions.map((r) => `${name(r)} ${r.n}`).join(", ")] : []), ""]);
  total.font = { bold: true };
  ws.getColumn(3).numFmt = "@";
  [8, 6, 13, 24, 10].forEach((w, i) => (ws.getColumn(i + 1).width = w));
  data.columns.forEach((_, i) => {
    const col = ws.getColumn(6 + i);
    col.width = 10;
    col.alignment = { horizontal: "center" };
  });
  ws.views = [{ state: "frozen", ySplit: 2, xSplit: 4 }];
  const buf = Buffer.from(await wb.xlsx.writeBuffer());
  return new Response(new Uint8Array(buf), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="subjects-class-${data.class.id}${filter!.sectionId ? `-section-${filter!.sectionId}` : ""}.xlsx"`,
      "Cache-Control": "private, no-store",
    },
  });
}
