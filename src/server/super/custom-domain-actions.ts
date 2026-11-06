"use server";

import { revalidatePath, updateTag } from "next/cache";
import { schoolLocaleTag } from "@/lib/tenant";
import { assertPermission } from "@/server/auth/dal";
import { checkSchoolDns, setCustomDomain, type DnsCheck } from "./custom-domain";

export type DomainState = { error?: string; value?: string; saved?: "saved" | "removed" | "unchanged"; dns?: DnsCheck[]; at?: number };

/** Save / remove the domain (intent "save" | "remove"), or check its DNS (intent "check"). */
export async function customDomainAction(schoolId: number, _prev: DomainState, formData: FormData): Promise<DomainState> {
  const user = await assertPermission("super.manage");
  const intent = String(formData.get("intent") ?? "save");
  const value = String(formData.get("domain") ?? "").slice(0, 300);
  const at = Date.now();

  if (intent === "check") {
    const dns = await checkSchoolDns(schoolId); // the saved domain, not what is typed
    return dns ? { dns, value, at } : { error: "nothing", value, at };
  }
  const r = await setCustomDomain(schoolId, intent === "remove" ? "" : value, user.id);
  if (!r.ok) return { error: r.error, value, at };
  if (r.changed) updateTag(schoolLocaleTag(schoolId)); // the school's language was cached under its old address
  revalidatePath(`/super/schools/${schoolId}`);
  revalidatePath("/super/schools");
  return { saved: !r.changed ? "unchanged" : r.domain ? "saved" : "removed", value: r.domain ?? "", at };
}
