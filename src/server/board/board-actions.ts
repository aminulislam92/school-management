"use server";

// The office's actions on the irregular board candidates (/admin/board-exams). Every one checks
// "student.write" (the admission office) on the server.
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { BoardCandidateKind, BoardCandidateStage, BoardExam } from "@prisma/client";
import { toEnglishDigits } from "@/lib/bangla";
import { isYmd } from "@/lib/dates";
import { parseAmount } from "@/lib/money";
import { getSchoolDb } from "@/lib/tenant";
import { assertPermission } from "@/server/auth/dal";
import { BOARD_EXAMS, CANDIDATE_KINDS } from "@/server/services/board";
import { parseBoardResult, parseCandidateForm } from "./board-schema";
import { addCandidate, billCandidate, removeCandidate, saveBoardResult, saveFeeRules, setStage, STAGES, updateCandidate } from "./candidates";

export type CandidateFormState = { errors?: Record<string, string>; error?: string; values?: Record<string, string | string[]>; saved?: boolean; at?: number };
export type SmallState = { error?: string; done?: string; at?: number };

const valuesOf = (f: FormData) => {
  const out: Record<string, string | string[]> = {};
  for (const k of new Set(f.keys())) {
    if (k.startsWith("$")) continue;
    out[k] = k === "subjectIds" ? f.getAll(k).map(String) : String(f.get(k) ?? "");
  }
  return out;
};
const examOk = (e: string): e is BoardExam => (BOARD_EXAMS as readonly string[]).includes(e);
const paths = () => {
  revalidatePath("/admin/board-exams");
  revalidatePath("/admin/fees/collect");
};

/** Put a student on the list (bound: the exam and the student). On success: their page. */
export async function addCandidateAction(exam: string, studentId: number, _prev: CandidateFormState, f: FormData): Promise<CandidateFormState> {
  const user = await assertPermission("student.write");
  if (!examOk(exam)) return { error: "notFound", at: Date.now() };
  const { school, sdb } = await getSchoolDb();
  const values = valuesOf(f);
  const p = parseCandidateForm(f);
  if (!p.ok) return { errors: p.errors, values, at: Date.now() };
  const r = await addCandidate(sdb, school.id, exam, studentId, p.data, user.id);
  if (!r.ok) return { error: r.error, errors: r.errors, values, at: Date.now() };
  paths();
  redirect(`/admin/board-exams/${r.id}?added=1`);
}

/** Save a candidate's details (bound: the candidate). */
export async function updateCandidateAction(id: number, _prev: CandidateFormState, f: FormData): Promise<CandidateFormState> {
  const user = await assertPermission("student.write");
  const { school, sdb } = await getSchoolDb();
  const values = valuesOf(f);
  const p = parseCandidateForm(f);
  if (!p.ok) return { errors: p.errors, values, at: Date.now() };
  const r = await updateCandidate(sdb, school.id, id, p.data, user.id);
  if (!r.ok) return { error: r.error, errors: r.errors, values, at: Date.now() };
  paths();
  return { saved: true, values, at: Date.now() };
}

/** Bill the form fill-up fee, then open the fee counter on this candidate. */
export async function billCandidateAction(id: number, _prev: SmallState, f: FormData): Promise<SmallState> {
  const user = await assertPermission("student.write");
  const { school, sdb } = await getSchoolDb();
  const due = String(f.get("dueDate") ?? "").trim();
  if (!isYmd(due)) return { error: "dueDate", at: Date.now() };
  const r = await billCandidate(sdb, school.id, id, due, user.id);
  if (!r.ok) return { error: r.error, at: Date.now() };
  paths();
  return { done: "billed", at: Date.now() };
}

export async function setStageAction(id: number, stage: BoardCandidateStage): Promise<SmallState> {
  const user = await assertPermission("student.write");
  if (!(STAGES as readonly string[]).includes(stage)) return { error: "stage", at: Date.now() };
  const { school, sdb } = await getSchoolDb();
  const r = await setStage(sdb, school.id, id, stage, user.id);
  if (!r.ok) return { error: r.error, at: Date.now() };
  paths();
  return { done: "stage", at: Date.now() };
}

export async function boardResultAction(id: number, _prev: SmallState, f: FormData): Promise<SmallState> {
  const user = await assertPermission("student.write");
  const p = parseBoardResult(f);
  if (!p.ok) return { error: p.error, at: Date.now() };
  const { school, sdb } = await getSchoolDb();
  const r = await saveBoardResult(sdb, school.id, id, p, user.id);
  if (!r.ok) return { error: r.error, at: Date.now() };
  paths();
  return { done: "result", at: Date.now() };
}

/** Take off the list (only while nothing hangs on it); back to the list. */
export async function removeCandidateAction(id: number, exam: string, _prev: SmallState, f: FormData): Promise<SmallState> {
  const user = await assertPermission("student.write");
  if (f.get("sure") !== "1") return { error: "sure", at: Date.now() };
  const { school, sdb } = await getSchoolDb();
  const r = await removeCandidate(sdb, school.id, id, user.id);
  if (!r.ok) return { error: r.error, at: Date.now() };
  paths();
  redirect(`/admin/board-exams?exam=${examOk(exam) ? exam : "SSC"}&removed=1`);
}

/** The fee for each kind: fee_<KIND> and per_<KIND> (both empty = no rule). */
export async function feeRulesAction(exam: string, _prev: SmallState & { errors?: Record<string, string> }, f: FormData): Promise<SmallState & { errors?: Record<string, string> }> {
  const user = await assertPermission("student.write");
  if (!examOk(exam)) return { error: "notFound", at: Date.now() };
  const rules: Partial<Record<BoardCandidateKind, { amount: string; perSubject: string } | null>> = {};
  const errors: Record<string, string> = {};
  for (const kind of CANDIDATE_KINDS) {
    const a = toEnglishDigits(String(f.get(`fee_${kind}`) ?? "")).trim();
    const per = toEnglishDigits(String(f.get(`per_${kind}`) ?? "")).trim();
    if (!a && !per) {
      rules[kind] = null;
      continue;
    }
    const amount = parseAmount(a || "0");
    const perSubject = parseAmount(per || "0");
    if (!amount) errors[`fee_${kind}`] = "fee";
    if (!perSubject) errors[`per_${kind}`] = "fee";
    if (amount && perSubject) rules[kind] = { amount, perSubject };
  }
  if (Object.keys(errors).length) return { errors, at: Date.now() };
  const { school, sdb } = await getSchoolDb();
  await saveFeeRules(sdb, school.id, exam, rules, user.id);
  paths();
  return { done: "fees", at: Date.now() };
}
