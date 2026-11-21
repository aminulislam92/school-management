"use server";

// The certificate settings page's saves (T13.7): one kind's prefix and sentences, or the
// letterhead. settings.manage and the plan's certificates module; the kind is checked here
// (it comes from the page).
import { revalidatePath } from "next/cache";
import type { CertificateKind } from "@prisma/client";
import { getSchoolDb } from "@/lib/tenant";
import { assertPermission, requireFeature } from "@/server/auth/dal";
import { CERTIFICATE_KINDS } from "./certificate-schema";
import { saveCertificateKind, saveLetterhead } from "./certificate-settings";
import { certificateKindInput, certificateKindValues, kindInputFromValues, LetterheadInput, letterheadValues } from "./certificate-text";

export type CertificateSettingsState = { ok?: boolean; errors?: Record<string, string>; values?: Record<string, string>; at?: number };

const issues = (list: { path: PropertyKey[]; message: string }[]) => {
  const errors: Record<string, string> = {};
  for (const i of list) errors[String(i.path[0] ?? "form")] ??= i.message;
  return errors;
};

/** Bound on the page: saveCertificateKindAction.bind(null, kind). */
export async function saveCertificateKindAction(kind: CertificateKind, _prev: CertificateSettingsState, formData: FormData): Promise<CertificateSettingsState> {
  const user = await assertPermission("settings.manage");
  await requireFeature("certificates");
  if (!(CERTIFICATE_KINDS as readonly string[]).includes(kind)) return { errors: { form: "kind" }, at: Date.now() };
  const values = certificateKindValues(kind, formData);
  const parsed = certificateKindInput(kind).safeParse(kindInputFromValues(kind, values));
  if (!parsed.success) return { errors: issues(parsed.error.issues), values, at: Date.now() };
  const { school, sdb } = await getSchoolDb();
  await saveCertificateKind(sdb, school.id, kind, parsed.data, user.id);
  revalidatePath("/admin/settings/certificates");
  return { ok: true, values, at: Date.now() };
}

export async function saveLetterheadAction(_prev: CertificateSettingsState, formData: FormData): Promise<CertificateSettingsState> {
  const user = await assertPermission("settings.manage");
  await requireFeature("certificates");
  const values = letterheadValues(formData);
  const parsed = LetterheadInput.safeParse(values);
  if (!parsed.success) return { errors: issues(parsed.error.issues), values, at: Date.now() };
  const { school, sdb } = await getSchoolDb();
  await saveLetterhead(sdb, school.id, parsed.data, user.id);
  revalidatePath("/admin/settings/certificates");
  return { ok: true, values, at: Date.now() };
}
