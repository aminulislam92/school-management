"use server";

// Library cards (T16.3): give, renew, replace a lost one — one member, or a section / class / all
// staff at once; the fee when ticked (a student's bill, a staff member's dues). library.manage.
import { revalidatePath } from "next/cache";
import { toDhakaYmd } from "@/lib/dates";
import { getSchoolDb } from "@/lib/tenant";
import { assertPermission } from "@/server/auth/dal";
import { type CardDone, type Holder, issueCard, issueToAll, renewAll, renewCard, replaceLostCard, type Scope } from "./cards";

const PATH = "/admin/library";

export type CardActionState = { error?: string; done?: { what: "issue" | "renew" | "lost"; number: string; expiresOn: string; fee: CardDone["fee"]; old?: string }; at?: number };

const holderOf = (formData: FormData): Holder | null => {
  const student = Number(formData.get("studentId") ?? 0);
  const staff = Number(formData.get("staffId") ?? 0);
  if (Number.isInteger(student) && student > 0) return { studentId: student };
  if (Number.isInteger(staff) && staff > 0) return { staffId: staff };
  return null;
};

/** One member: `what` = issue | renew | lost. */
export async function memberCardAction(_prev: CardActionState, formData: FormData): Promise<CardActionState> {
  const user = await assertPermission("library.manage");
  const h = holderOf(formData);
  const what = String(formData.get("what") ?? "");
  if (!h || !["issue", "renew", "lost"].includes(what)) return { error: "notMember", at: Date.now() };
  const { school, sdb } = await getSchoolDb();
  const today = toDhakaYmd(new Date());
  const opts = { withFee: formData.get("withFee") === "on" };
  if (what === "lost") {
    const r = await replaceLostCard(sdb, school.id, user.id, h, today, opts);
    if (!r.ok) return { error: r.error, at: Date.now() };
    revalidatePath(PATH, "layout");
    return { done: { what: "lost", number: r.number, expiresOn: r.expiresOn, fee: r.fee, old: r.old }, at: Date.now() };
  }
  const r = what === "issue" ? await issueCard(sdb, school.id, user.id, h, today, opts) : await renewCard(sdb, school.id, user.id, h, today, opts);
  if (!r.ok) return { error: r.error, at: Date.now() };
  revalidatePath(PATH, "layout");
  return { done: { what: what as "issue" | "renew", number: r.number, expiresOn: r.expiresOn, fee: r.fee }, at: Date.now() };
}

export type BulkCardState = { error?: string; values?: Record<string, string>; issued?: { given: number; had: number; noBill: number }; renewed?: { renewed: number; skipped: number }; at?: number };

/** A section, a class or all staff: give cards to those without, or renew everyone's. */
export async function bulkCardAction(_prev: BulkCardState, formData: FormData): Promise<BulkCardState> {
  const user = await assertPermission("library.manage");
  const values = { scope: String(formData.get("scope") ?? ""), withFee: formData.get("withFee") === "on" ? "on" : "" };
  const [kind, raw] = values.scope.split(":");
  const n = Number(raw);
  const scope: Scope | null = kind === "staff" ? { staff: true } : kind === "section" && n > 0 ? { sectionId: n } : kind === "class" && n > 0 ? { classId: n } : null;
  if (!scope) return { error: "scope", values, at: Date.now() };
  const { school, sdb } = await getSchoolDb();
  // the section or class must be this school's (sdb finds only its own)
  if ("sectionId" in scope && !(await sdb.section.count({ where: { id: scope.sectionId } }))) return { error: "scope", values, at: Date.now() };
  if ("classId" in scope && !(await sdb.schoolClass.count({ where: { id: scope.classId } }))) return { error: "scope", values, at: Date.now() };
  const today = toDhakaYmd(new Date());
  const opts = { withFee: values.withFee === "on" };
  const intent = formData.get("intent");
  revalidatePath(PATH, "layout");
  if (intent === "renew") return { renewed: await renewAll(sdb, school.id, user.id, scope, today, opts), values, at: Date.now() };
  return { issued: await issueToAll(sdb, school.id, user.id, scope, today, opts), values, at: Date.now() };
}
