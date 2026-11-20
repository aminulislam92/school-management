"use server";

// The papers of an application (T10.4): the office (admission.manage). Bound to the circular or
// the application; the service reads them through sdb (another school's id finds nothing).
import { revalidatePath } from "next/cache";
import { getSchoolDb } from "@/lib/tenant";
import { assertPermission } from "@/server/auth/dal";
import { DOC_KINDS, parseSeatDocsForm } from "./admission-docs-schema";
import { saveDocChecks, saveSeatDocs } from "./admission-docs";

export type DocsState = { error?: string; done?: boolean; changed?: number; at?: number };

/** Which papers each class of the circular asks for. Fields: doc_<seatId>_<KIND>. */
export async function saveSeatDocsAction(circularId: number, _prev: DocsState, formData: FormData): Promise<DocsState> {
  const user = await assertPermission("admission.manage");
  const { school, sdb } = await getSchoolDb();
  const seats = await sdb.admissionSeat.findMany({ where: { circularId }, select: { id: true } });
  const r = await saveSeatDocs(sdb, school.id, circularId, parseSeatDocsForm(formData, seats.map((s) => s.id)), user.id);
  if (!r.ok) return { error: r.error, at: Date.now() };
  revalidatePath(`/admin/admission/${circularId}`, "layout");
  revalidatePath("/admission", "layout");
  return { done: true, changed: r.changed, at: Date.now() };
}

/** The originals the office has seen: a checkbox `seen_<KIND>` per paper. */
export async function saveDocChecksAction(applicationId: number, _prev: DocsState, formData: FormData): Promise<DocsState> {
  const user = await assertPermission("admission.manage");
  const { school, sdb } = await getSchoolDb();
  const seen = DOC_KINDS.filter((k) => formData.get(`seen_${k}`) === "on");
  const r = await saveDocChecks(sdb, school.id, applicationId, seen, user.id);
  if (!r.ok) return { error: r.error, at: Date.now() };
  revalidatePath("/admin/admission", "layout");
  return { done: true, changed: r.changed, at: Date.now() };
}
