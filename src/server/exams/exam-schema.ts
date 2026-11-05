// Rules for the exam forms (US-7.1). No database access, so the browser forms can import it.
import type { ExamType } from "@prisma/client";
import { isYmd } from "@/lib/dates";
import { toEnglishDigits } from "@/lib/bangla";
import { checkSplit, withPass, type MarksSplit } from "@/server/services/marks-split";

export const EXAM_TYPES = ["CLASS_TEST", "HALF_YEARLY", "PRE_TEST", "TEST", "ANNUAL", "OTHER"] as const satisfies readonly ExamType[];

export type ExamValues = { sessionId: string; name: string; type: string; startDate: string; endDate: string; classIds: string[] };
export type ExamInput = { sessionId: number; name: string; type: ExamType; startDate: string | null; endDate: string | null; classIds: number[] };

export const examFormValues = (f: FormData): ExamValues => ({
  sessionId: String(f.get("sessionId") ?? ""),
  name: String(f.get("name") ?? ""),
  type: String(f.get("type") ?? ""),
  startDate: String(f.get("startDate") ?? ""),
  endDate: String(f.get("endDate") ?? ""),
  classIds: f.getAll("classId").map(String),
});

/** Every problem at once (field → message key), or the cleaned exam. */
export function parseExamForm(v: ExamValues): { ok: true; data: ExamInput } | { ok: false; errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  const sessionId = Number(v.sessionId);
  if (!Number.isInteger(sessionId) || sessionId <= 0) errors.sessionId = "session";
  const name = v.name.trim().replace(/\s+/g, " ");
  if (name.length < 2 || name.length > 80) errors.name = "name";
  if (!(EXAM_TYPES as readonly string[]).includes(v.type)) errors.type = "type";
  const date = (s: string) => (s.trim() === "" ? null : isYmd(s.trim()) ? s.trim() : undefined);
  const startDate = date(v.startDate);
  const endDate = date(v.endDate);
  if (startDate === undefined) errors.startDate = "date";
  if (endDate === undefined) errors.endDate = "date";
  if (startDate && endDate && endDate < startDate) errors.endDate = "endBeforeStart";
  const classIds = [...new Set(v.classIds.map(Number))].filter((n) => Number.isInteger(n) && n > 0);
  if (classIds.length === 0) errors.classIds = "classes";
  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, data: { sessionId, name, type: v.type as ExamType, startDate: startDate ?? null, endDate: endDate ?? null, classIds } };
}

// ── One class's subjects in an exam ─────────────────────────────────────

export const SPLIT_FIELDS = ["writtenFull", "writtenPass", "mcqFull", "mcqPass", "practicalFull", "practicalPass"] as const;
export type ExamSubjectRow = MarksSplit & { id: number; examDate: string | null };

/**
 * The marks grid of one class: fields `<examSubjectId>:<field>` (and `<id>:examDate`).
 * An empty pass mark means 33%. Returns every bad row, or the cleaned rows.
 */
export function parseSubjectGrid(fields: Record<string, string>, ids: number[]): { ok: true; rows: ExamSubjectRow[] } | { ok: false; errors: Record<number, string> } {
  const errors: Record<number, string> = {};
  const rows: ExamSubjectRow[] = [];
  const num = (s: string | undefined) => {
    const t = toEnglishDigits(s ?? "").trim();
    return t === "" ? null : /^\d{1,3}$/.test(t) ? Number(t) : NaN;
  };
  for (const id of ids) {
    const get = (f: string) => num(fields[`${id}:${f}`]);
    const full = { writtenFull: get("writtenFull") ?? 0, mcqFull: get("mcqFull") ?? 0, practicalFull: get("practicalFull") ?? 0 };
    const split = withPass(full, { writtenPass: get("writtenPass"), mcqPass: get("mcqPass"), practicalPass: get("practicalPass") });
    const examDate = (fields[`${id}:examDate`] ?? "").trim();
    if (examDate && !isYmd(examDate)) {
      errors[id] = "date";
      continue;
    }
    const bad = Object.values(split).some((n) => Number.isNaN(n)) ? { error: "negative" } : checkSplit(split);
    if (bad) {
      errors[id] = bad.error;
      continue;
    }
    rows.push({ id, examDate: examDate || null, ...split });
  }
  return Object.keys(errors).length ? { ok: false, errors } : { ok: true, rows };
}
