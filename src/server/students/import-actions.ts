"use server";

import { revalidatePath } from "next/cache";
import { getSchoolDb } from "@/lib/tenant";
import { assertPermission } from "@/server/auth/dal";
import { checkImport, readImportFile, runImport, type CheckedRow, type ImportOutcome } from "./import";

export type ImportState = {
  stage?: "checked" | "done";
  /** the file itself is wrong: tooBig, notReadable, empty, noHeader, tooMany, noFile, session */
  error?: string;
  missing?: string[];
  rows?: CheckedRow[];
  okCount?: number;
  /** the whole list: planLimit:<seats left> */
  formProblem?: string | null;
  outcome?: ImportOutcome;
  /** the file name the result is for, so the page can tell the list was checked */
  file?: string;
  at?: number;
};

/** Fields: file, sessionId, mode ("check" = nothing saved, "import" = admit them all when every row is right). */
export async function importStudentsAction(_prev: ImportState, formData: FormData): Promise<ImportState> {
  const user = await assertPermission("student.write");
  const { school, sdb } = await getSchoolDb();
  const at = Date.now();
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "noFile", at };
  const sessionId = Number(formData.get("sessionId"));
  if (!Number.isInteger(sessionId) || sessionId <= 0) return { error: "session", at };
  const read = await readImportFile(file.name, await file.arrayBuffer());
  if (!read.ok) return { error: read.error, missing: read.missing, file: file.name, at };

  if (formData.get("mode") !== "import") {
    const c = await checkImport(sdb, sessionId, read.rows);
    if (c.formProblem === "session") return { error: "session", at };
    return { stage: "checked", rows: c.rows, okCount: c.ready.length, formProblem: c.formProblem, file: file.name, at };
  }
  const r = await runImport(sdb, school.id, sessionId, read.rows, user.id);
  if (!r.ok) return { stage: "checked", rows: r.check.rows, okCount: r.check.ready.length, formProblem: r.check.formProblem, file: file.name, at };
  revalidatePath("/admin/students");
  return { stage: "done", outcome: { created: r.created, failed: r.failed }, file: file.name, at };
}
