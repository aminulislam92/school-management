"use server";

// /admin/finance/heads — the school's income and expense heads (T21.1). finance.setup (ADMIN);
// a view-only school saves nothing.
import { revalidatePath } from "next/cache";
import { getSchoolDb } from "@/lib/tenant";
import { assertPermission } from "@/server/auth/dal";
import { addHead, moveHead, renameHead, setHeadActive } from "./heads";
import { FINANCE_KINDS, parseHeadForm } from "./heads-schema";

export type HeadFormState = { errors?: Record<string, string>; values?: { nameBn: string; nameEn: string }; saved?: boolean; at: number };

const refresh = () => {
  revalidatePath("/admin/finance/heads");
  revalidatePath("/admin/expenses");
};
const idOf = (f: FormData) => {
  const id = Number(f.get("id"));
  return Number.isInteger(id) && id > 0 ? id : null;
};

/** Adds a head (no `id`, with `kind`) or renames one (`id`). */
export async function saveHeadAction(_prev: HeadFormState, formData: FormData): Promise<HeadFormState> {
  const user = await assertPermission("finance.setup");
  const values = { nameBn: String(formData.get("nameBn") ?? ""), nameEn: String(formData.get("nameEn") ?? "") };
  const parsed = parseHeadForm(values);
  if (!parsed.ok) return { errors: parsed.errors, values, at: Date.now() };
  const { school, sdb } = await getSchoolDb();
  const id = idOf(formData);
  const kind = String(formData.get("kind"));
  const r = id
    ? await renameHead(sdb, school.id, id, parsed.data, user.id)
    : (FINANCE_KINDS as readonly string[]).includes(kind)
      ? await addHead(sdb, school.id, kind as (typeof FINANCE_KINDS)[number], parsed.data, user.id)
      : ({ ok: false, error: "notFound" } as const);
  if (!r.ok) return { errors: { [r.error === "taken" ? "nameBn" : "form"]: r.error }, values, at: Date.now() };
  refresh();
  return { saved: true, at: Date.now() };
}

export async function toggleHeadAction(formData: FormData) {
  const user = await assertPermission("finance.setup");
  const id = idOf(formData);
  if (!id) return;
  const { school, sdb } = await getSchoolDb();
  await setHeadActive(sdb, school.id, id, formData.get("on") === "1", user.id);
  refresh();
}

export async function moveHeadAction(formData: FormData) {
  const user = await assertPermission("finance.setup");
  const id = idOf(formData);
  if (!id) return;
  const { school, sdb } = await getSchoolDb();
  await moveHead(sdb, school.id, id, formData.get("step") === "up" ? -1 : 1, user.id);
  refresh();
}
