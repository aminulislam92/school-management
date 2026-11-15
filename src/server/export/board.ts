// The irregular board candidates as Excel / PDF (/admin/board-exams, the same filters): to check
// the board's online form (eFF) against, and to keep on file.
import "server-only";
import type { Role } from "@prisma/client";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { toDhakaYmd } from "@/lib/dates";
import { audit } from "@/server/audit";
import { listCandidates } from "@/server/board/candidates";
import { parseCandidateParams } from "@/server/board/board-query";
import type { SchoolDb } from "@/server/db/school-db";
import type { XlsxInput } from "./xlsx";

type Params = Record<string, string | string[] | undefined>;

export async function boardCandidatesWorkbook(sdb: SchoolDb, school: { id: number; code: string; nameBn: string; nameEn: string }, user: { id: number; roles: readonly Role[] }, params: Params, now = new Date()) {
  const t = await getTranslations("boardExams");
  const te = await getTranslations("exportFiles");
  const tf = await getTranslations("admissionForm");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  const name = (x: { nameBn: string; nameEn: string } | null) => (x ? (bn ? x.nameBn : x.nameEn) : "");
  const q = parseCandidateParams(params);
  const rows = await listCandidates(sdb, q.exam, { examYear: q.examYear, kind: q.kind, stage: q.stage, fee: q.fee, q: q.q });
  const taka = (x: string) => format.number(Number(x), { maximumFractionDigits: 2 });
  const table: XlsxInput = {
    sheetName: t(`exams.${q.exam}`),
    title: `${bn ? school.nameBn : school.nameEn} — ${t("listTitle", { exam: t(`exams.${q.exam}`), year: q.examYear ?? "" })}`,
    subtitle: [
      ...(q.kind ? [`${t("kind")}: ${t(`kinds.${q.kind}`)}`] : []),
      ...(q.stage ? [`${t("stage")}: ${t(`stages.${q.stage}`)}`] : []),
      ...(q.q ? [`${te("search")}: ${q.q}`] : []),
      te("count", { n: rows.length }),
      te("made", { when: format.dateTime(now, { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Dhaka" }) }),
    ],
    columns: [
      { header: t("section"), width: 8 },
      { header: t("roll"), width: 6, kind: "text" },
      { header: t("studentId"), width: 11, kind: "text" },
      { header: tf("nameBn"), width: 22 },
      { header: tf("nameEn"), width: 22 },
      { header: t("father"), width: 20 },
      { header: t("group"), width: 10 },
      { header: t("examYear"), width: 7, kind: "text" },
      { header: t("kind"), width: 16 },
      { header: t("prevYear"), width: 8, kind: "text" },
      { header: t("prevRoll"), width: 10, kind: "text" },
      { header: t("regNo"), width: 12, kind: "text" },
      { header: t("regSession"), width: 9, kind: "text" },
      { header: t("subjects"), width: 30 },
      { header: t("phone"), width: 13, kind: "text" },
      { header: t("fee"), width: 9 },
      { header: t("feeDue"), width: 9 },
      { header: t("stage"), width: 14 },
      { header: t("boardResult"), width: 12 },
    ],
    rows: rows.map((r) => [
      r.enrollment.section.name, String(r.enrollment.roll), r.enrollment.student.studentCode, r.enrollment.student.nameBn, r.enrollment.student.nameEn,
      r.enrollment.student.fatherName ?? "", name(r.enrollment.group), String(r.examYear), t(`kinds.${r.kind}`), r.prevYear ? String(r.prevYear) : "", r.prevRoll ?? "",
      r.regNo ?? "", r.regSession ?? "",
      r.allSubjects ? t("allSubjects") : r.subjects.map((s) => `${s.subject.code} ${name(s.subject)}`).join(", "),
      r.enrollment.student.guardians[0]?.guardian.phone ?? "",
      taka(r.fee.total), taka(r.fee.due), t(`stages.${r.stage}`),
      r.boardPassed === null ? "" : r.boardPassed ? t("passedGpa", { gpa: r.boardGpa ?? "" }) : t("failed"),
    ]),
  };
  await audit(sdb, { schoolId: school.id, userId: user.id, action: "EXPORT", entity: "BoardCandidate", entityId: q.exam, after: { rows: rows.length, format: params.format === "pdf" ? "PDF" : "Excel" } });
  return { table, fileName: `${school.code}-${q.exam.toLowerCase()}-irregular-${q.examYear ?? "all"}-${toDhakaYmd(now)}` };
}
