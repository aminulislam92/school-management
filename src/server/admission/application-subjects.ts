// The subjects a parent chose on the application (T10.9), for the office (T10.10): shown by name
// wherever the application is (its page, the parent's copy, the PDF, the Excel file), counted on
// the circular's dashboard, and changed by the office before admission — by the same rules as the
// parent's form (checkSubjectChoice), logged with the subject codes. Always `sdb`.
import "server-only";
import { electiveOffer } from "@/server/academic/elective-offer";
import { audit } from "@/server/audit";
import type { SchoolDb } from "@/server/db/school-db";
import { offerFor } from "@/server/services/electives";
import { checkSubjectChoice } from "./admission-schema";

/** The stored list (JSON) as ids. */
export const readSubjectIds = (v: unknown): number[] => (Array.isArray(v) ? v.filter((x): x is number => Number.isInteger(x)) : []);

export type SubjectName = { code: string; nameBn: string; nameEn: string };

/** Names for these subject ids (this school's only). */
export async function subjectNames(sdb: SchoolDb, ids: readonly number[]): Promise<Map<number, SubjectName>> {
  const want = [...new Set(ids)];
  if (want.length === 0) return new Map();
  const rows = await sdb.subject.findMany({ where: { id: { in: want } }, select: { id: true, code: true, nameBn: true, nameEn: true } });
  return new Map(rows.map((r) => [r.id, { code: r.code, nameBn: r.nameBn, nameEn: r.nameEn }]));
}

/**
 * One application's subjects as two lines: the main ones and the 4th ("138 জীববিজ্ঞান",
 * "134 কৃষিশিক্ষা"); null when it has none.
 */
export function subjectLines(a: { electiveSubjectIds: unknown; optionalSubjectId: number | null }, names: Map<number, SubjectName>, bn: boolean) {
  const ids = readSubjectIds(a.electiveSubjectIds);
  if (ids.length === 0) return null;
  const one = (id: number) => {
    const s = names.get(id);
    return s ? `${s.code} ${bn ? s.nameBn : s.nameEn}` : String(id);
  };
  return { main: ids.filter((id) => id !== a.optionalSubjectId).map(one).join(", ") || null, fourth: a.optionalSubjectId ? one(a.optionalSubjectId) : null };
}

/** What the office's change form needs: what this class and group offer, and the choice now. Null when nothing is offered. */
export async function subjectChoiceFor(sdb: SchoolDb, app: { classId: number; groupId: number | null }) {
  const offer = await electiveOffer(sdb, [app.classId]);
  const now = offerFor(offer.electives, offer.rules, app.classId, app.groupId);
  return now.offered.length > 0 ? now : null;
}

export type SubjectChangeResult = { ok: true } | { ok: false; errors: Record<string, string> };

/** The office changes the choice (not after admission). Logged with codes: "138, 134 (৪র্থ 134)". */
export async function changeApplicationSubjects(sdb: SchoolDb, schoolId: number, circularId: number, id: number, raw: { electiveSubjectIds: string; optionalSubjectId: string }, actorId: number): Promise<SubjectChangeResult> {
  const a = await sdb.admissionApplication.findFirst({
    where: { id, circularId },
    select: { id: true, appNo: true, status: true, groupId: true, electiveSubjectIds: true, optionalSubjectId: true, seat: { select: { classId: true } } },
  });
  if (!a) return { ok: false, errors: { form: "notFound" } };
  if (a.status === "ADMITTED") return { ok: false, errors: { form: "admitted" } };
  const offer = await subjectChoiceFor(sdb, { classId: a.seat.classId, groupId: a.groupId });
  if (!offer) return { ok: false, errors: { form: "noSubjects" } };
  const c = checkSubjectChoice(raw.electiveSubjectIds, raw.optionalSubjectId, offer);
  if (!c.ok) return c;
  const names = await subjectNames(sdb, [...readSubjectIds(a.electiveSubjectIds), ...c.electiveSubjectIds]);
  const codes = (ids: number[], fourth: number | null) => (ids.length ? `${ids.map((x) => names.get(x)?.code ?? x).join(", ")}${fourth ? ` (4th ${names.get(fourth)?.code ?? fourth})` : ""}` : null);
  await sdb.$transaction(async (tx) => {
    await tx.admissionApplication.updateMany({ where: { id: a.id }, data: { electiveSubjectIds: c.electiveSubjectIds, optionalSubjectId: c.optionalSubjectId } });
    await audit(tx, {
      schoolId, userId: actorId, action: "UPDATE", entity: "AdmissionApplication", entityId: a.id,
      before: { appNo: a.appNo, subjects: codes(readSubjectIds(a.electiveSubjectIds), a.optionalSubjectId) },
      after: { appNo: a.appNo, subjects: codes(c.electiveSubjectIds, c.optionalSubjectId) },
    });
  });
  return { ok: true };
}

/**
 * The circular's dashboard: per class, how many chose each subject as a main one and as the 4th
 * (rejected applications not counted). Sorted by the subject code.
 */
export async function subjectCounts(sdb: SchoolDb, circularId: number) {
  const rows = await sdb.admissionApplication.findMany({ where: { circularId, status: { not: "REJECTED" } }, select: { seatId: true, electiveSubjectIds: true, optionalSubjectId: true } });
  const per = new Map<number, Map<number, { main: number; fourth: number }>>();
  for (const r of rows) {
    const ids = readSubjectIds(r.electiveSubjectIds);
    if (ids.length === 0) continue;
    const m = per.get(r.seatId) ?? new Map<number, { main: number; fourth: number }>();
    for (const id of ids) {
      const c = m.get(id) ?? { main: 0, fourth: 0 };
      if (id === r.optionalSubjectId) c.fourth++;
      else c.main++;
      m.set(id, c);
    }
    per.set(r.seatId, m);
  }
  const names = await subjectNames(sdb, [...per.values()].flatMap((m) => [...m.keys()]));
  return [...per].map(([seatId, m]) => ({
    seatId,
    subjects: [...m].map(([id, c]) => ({ id, ...(names.get(id) ?? { code: String(id), nameBn: "—", nameEn: "—" }), ...c })).sort((x, y) => x.code.localeCompare(y.code)),
  }));
}
