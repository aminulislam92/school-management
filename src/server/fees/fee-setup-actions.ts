"use server";

import { revalidatePath } from "next/cache";
import { toDhakaYmd } from "@/lib/dates";
import { getSchoolDb } from "@/lib/tenant";
import { assertPermission } from "@/server/auth/dal";
import type { NamedFormState, RowActionState } from "@/server/academic/class-actions";
import { FEE_TYPE_FIELDS, parseFeeTypeForm } from "./fee-type-schema";
import { deleteFeeType, saveFeeType, setFeeTypeActive } from "./fee-types";
import { DISCOUNT_FIELDS, parseDiscountForm } from "./discount-schema";
import { addDiscount, setDiscountActive } from "./discounts";
import { generateInvoices, type InvoiceRequest } from "./invoices";
import { LATE_FEE_FIELDS, parseLateFeeForm } from "./late-fee-schema";
import { saveLateFeeRule } from "./late-fee-rules";
import { copyStructures, saveStructures } from "./structures";

const TYPES = "/admin/fees/types";
const STRUCTURES = "/admin/fees/structures";
const DISCOUNTS = "/admin/fees/discounts";

async function context() {
  const user = await assertPermission("fee.setup");
  const { school, sdb } = await getSchoolDb();
  return { user, schoolId: school.id, sdb };
}

/** Add (id = null, bound on the page) or edit a fee type. */
export async function saveFeeTypeAction(id: number | null, _prev: NamedFormState, formData: FormData): Promise<NamedFormState> {
  const { user, schoolId, sdb } = await context();
  const values = Object.fromEntries(FEE_TYPE_FIELDS.map((k) => [k, String(formData.get(k) ?? "")]));
  const parsed = parseFeeTypeForm(formData);
  if (!parsed.success) {
    const errors: Record<string, string> = {};
    for (const i of parsed.error.issues) errors[String(i.path[0])] ??= i.message;
    return { errors, values, at: Date.now() };
  }
  const r = await saveFeeType(sdb, schoolId, id, parsed.data, user.id);
  if (!r.ok) return { errors: { [r.field ?? "form"]: r.error }, values, at: Date.now() };
  revalidatePath(TYPES);
  revalidatePath(STRUCTURES);
  // A new type: empty the form for the next one; an edit: keep what was saved.
  return { saved: true, values: id ? values : { ...values, nameBn: "", nameEn: "" }, at: Date.now() };
}

export async function setFeeTypeActiveAction(_prev: RowActionState, formData: FormData): Promise<RowActionState> {
  const { user, schoolId, sdb } = await context();
  const r = await setFeeTypeActive(sdb, schoolId, Number(formData.get("id")), formData.get("active") === "1", user.id);
  if (!r.ok) return { error: `fees.${r.error}`, at: Date.now() };
  revalidatePath(TYPES);
  revalidatePath(STRUCTURES);
  return { at: Date.now() };
}

export async function deleteFeeTypeAction(_prev: RowActionState, formData: FormData): Promise<RowActionState> {
  const { user, schoolId, sdb } = await context();
  const r = await deleteFeeType(sdb, schoolId, Number(formData.get("id")), user.id);
  if (!r.ok) return { error: `fees.${r.error}`, at: Date.now() };
  revalidatePath(TYPES);
  return { at: Date.now() };
}

export type StructuresState = { error?: string; badCells?: string[]; changed?: number; values?: Record<string, string>; at?: number };

/** The whole grid of one session (bound on the page). Every box is a field named by its cell key. */
export async function saveStructuresAction(sessionId: number, _prev: StructuresState, formData: FormData): Promise<StructuresState> {
  const { user, schoolId, sdb } = await context();
  const cells: Record<string, string> = {};
  for (const [k, v] of formData.entries()) if (/^\d+:(all|\d+):\d+$/.test(k)) cells[k] = String(v);
  const r = await saveStructures(sdb, schoolId, sessionId, cells, user.id);
  if (!r.ok) return { error: r.error, badCells: r.cells, values: cells, at: Date.now() };
  revalidatePath(STRUCTURES);
  revalidatePath(TYPES);
  return { changed: r.changed, at: Date.now() };
}

export async function copyStructuresAction(_prev: RowActionState, formData: FormData): Promise<RowActionState> {
  const { user, schoolId, sdb } = await context();
  const r = await copyStructures(sdb, schoolId, Number(formData.get("fromSessionId")), Number(formData.get("toSessionId")), user.id);
  if (!r.ok) return { error: `fees.${r.error}`, at: Date.now() };
  if (r.changed === 0) return { error: "fees.nothingToCopy", at: Date.now() };
  revalidatePath(STRUCTURES);
  return { at: Date.now() };
}

// ── Discounts (US-6.3) ──────────────────────────────────────────────────

export async function addDiscountAction(_prev: NamedFormState, formData: FormData): Promise<NamedFormState> {
  const { user, schoolId, sdb } = await context();
  const values = Object.fromEntries(DISCOUNT_FIELDS.map((k) => [k, String(formData.get(k) ?? "")]));
  const parsed = parseDiscountForm(formData);
  if (!parsed.success) return { errors: parsed.errors, values, at: Date.now() };
  const r = await addDiscount(sdb, schoolId, parsed.data, user.id);
  if (!r.ok) return { errors: { [r.field ?? "form"]: r.error }, values, at: Date.now() };
  revalidatePath(DISCOUNTS);
  // Keep the fee type and kind for the next one (often the same for siblings); clear the rest.
  return { saved: true, values: { ...values, studentCode: "", value: "", reason: "" }, at: Date.now() };
}

export async function setDiscountActiveAction(_prev: RowActionState, formData: FormData): Promise<RowActionState> {
  const { user, schoolId, sdb } = await context();
  const r = await setDiscountActive(sdb, schoolId, Number(formData.get("id")), formData.get("active") === "1", user.id);
  if (!r.ok) return { error: `fees.${r.error}`, at: Date.now() };
  revalidatePath(DISCOUNTS);
  return { at: Date.now() };
}

// ── Invoices (US-6.4) ───────────────────────────────────────────────────

export type GenerateState = { error?: string; made?: number; total?: string; already?: number; at?: number };

/** Bound on the page with the request the admin previewed; everything is planned again here. */
export async function generateInvoicesAction(req: InvoiceRequest): Promise<GenerateState> {
  const { user, schoolId, sdb } = await context();
  const r = await generateInvoices(sdb, schoolId, req, user.id, toDhakaYmd(new Date()));
  if (!r.ok) return { error: r.error, at: Date.now() };
  revalidatePath("/admin/fees/invoices/generate");
  return { made: r.made, total: r.total, already: r.already, at: Date.now() };
}

// ── Late-fee rules (US-6.5) ─────────────────────────────────────────────

export type LateFeeState = { errors?: Record<string, string>; values?: Record<string, string>; saved?: "saved" | "unchanged"; at?: number };

/** One fee type's rule (bound with the fee type id on the page). */
export async function saveLateFeeRuleAction(feeTypeId: number, _prev: LateFeeState, formData: FormData): Promise<LateFeeState> {
  const { user, schoolId, sdb } = await context();
  const values = Object.fromEntries(LATE_FEE_FIELDS.map((k) => [k, String(formData.get(k) ?? "")]));
  const parsed = parseLateFeeForm(formData);
  if (!parsed.success) return { errors: parsed.errors, values, at: Date.now() };
  const r = await saveLateFeeRule(sdb, schoolId, feeTypeId, parsed.data, user.id);
  if (!r.ok) return { errors: { form: r.error }, values, at: Date.now() };
  revalidatePath("/admin/settings/late-fees");
  return { saved: r.changed ? "saved" : "unchanged", at: Date.now() };
}
