"use server";

// The lending desk (T16.5): one box takes every scan or typed code — a card or Student ID picks
// the member, a book's accession number lends it to that member, a book that is out opens its
// return. Returning (with an admin's waiver of the fine, a reason needed). library.manage.
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { toDhakaYmd } from "@/lib/dates";
import { getSchoolDb } from "@/lib/tenant";
import { assertPermission } from "@/server/auth/dal";
import { can } from "@/server/auth/permissions";
import type { LendRefusal } from "@/server/services/library";
import { lendBook, memberParam, parseMember, readDeskCode, returnBook } from "./loans";

const DESK = "/admin/library/desk";

export type DeskState = {
  error?: "notFound" | "pickMember";
  lent?: { accession: string; dueOn: string; warnings: "overdue"[] };
  refused?: { accession: string; reasons: LendRefusal[] };
  code?: string;
  at?: number;
};

export async function deskScanAction(_prev: DeskState, formData: FormData): Promise<DeskState> {
  const user = await assertPermission("library.manage");
  const code = String(formData.get("code") ?? "").trim().slice(0, 200);
  const member = parseMember(formData.get("member") as string | null);
  const { school, sdb } = await getSchoolDb();
  const r = await readDeskCode(sdb, code);
  if (!r) return { error: "notFound", code, at: Date.now() };
  if (r.kind === "member") {
    redirect(`${DESK}?member=${memberParam(r.holder)}${r.scannedCard && r.scannedCard.status !== "ACTIVE" ? `&scanned=${encodeURIComponent(r.scannedCard.number)}` : ""}`);
  }
  if (r.status === "ON_LOAN") redirect(`${DESK}?${member ? `member=${memberParam(member)}&` : ""}return=${r.copyId}`);
  if (!member) return { error: "pickMember", code, at: Date.now() };
  const lent = await lendBook(sdb, school.id, user.id, member, r.copyId, toDhakaYmd(new Date()));
  revalidatePath(DESK);
  if (!lent.ok) return { refused: { accession: code, reasons: lent.reasons }, at: Date.now() };
  return { lent: { accession: code, dueOn: lent.dueOn, warnings: lent.warnings }, at: Date.now() };
}

export type ReturnState = { error?: string; at?: number };

/** Take the book back; an admin may waive the fine (a reason needed). Back to the desk with what happened. */
export async function returnLoanAction(loanId: number, _prev: ReturnState, formData: FormData): Promise<ReturnState> {
  const user = await assertPermission("library.manage");
  const waive = formData.get("waive") === "on" && can(user.roles, "library.settings") ? { reason: String(formData.get("reason") ?? "") } : null;
  const { school, sdb } = await getSchoolDb();
  const r = await returnBook(sdb, school.id, user.id, loanId, toDhakaYmd(new Date()), waive);
  if (!r.ok) return { error: r.error, at: Date.now() };
  revalidatePath("/admin/library", "layout");
  const member = parseMember(formData.get("member") as string | null);
  redirect(`${DESK}?${member ? `member=${memberParam(member)}&` : ""}returned=${loanId}`);
}
