// Forms of the SMS money pages (credit price, packages, selling credits). No database here.
import { toEnglishDigits } from "@/lib/bangla";
import { takaToPaisa } from "./sms-schema";

const text = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const int = (raw: string) => {
  const s = toEnglishDigits(raw).replace(/,/g, "");
  return /^-?\d{1,7}$/.test(s) ? Number(s) : null;
};

export function parsePriceForm(f: FormData) {
  const p = takaToPaisa(text(f, "price"));
  return p === null || p < 1 || p > 1000 ? null : p;
}

export function parsePackageForm(f: FormData): { ok: true; data: { name: string; credits: number; pricePaisa: number } } | { ok: false; errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  const name = text(f, "name");
  const credits = int(text(f, "credits"));
  const pricePaisa = takaToPaisa(text(f, "price"));
  if (!name) errors.name = "required";
  else if (name.length > 60) errors.name = "long";
  if (credits === null || credits < 1 || credits > 1_000_000) errors.credits = "credits";
  if (pricePaisa === null || pricePaisa < 1) errors.price = "price";
  return Object.keys(errors).length ? { ok: false, errors } : { ok: true, data: { name, credits: credits!, pricePaisa: pricePaisa! } };
}

/** A package (its credits and price), or a custom number with the amount paid; negative = a correction. */
export function parseSellForm(f: FormData, packages: readonly { id: number; credits: number; pricePaisa: number }[]): { ok: true; data: { credits: number; amountPaisa: number; note: string | null } } | { ok: false; errors: Record<string, string> } {
  const pick = text(f, "package");
  const note = text(f, "note").slice(0, 200) || null;
  if (pick && pick !== "custom") {
    const p = packages.find((x) => String(x.id) === pick);
    if (!p) return { ok: false, errors: { package: "package" } };
    return { ok: true, data: { credits: p.credits, amountPaisa: p.pricePaisa, note } };
  }
  const credits = int(text(f, "credits"));
  const amountPaisa = text(f, "amount") ? takaToPaisa(text(f, "amount")) : 0;
  const errors: Record<string, string> = {};
  if (credits === null || credits === 0 || Math.abs(credits) > 1_000_000) errors.credits = "credits";
  if (amountPaisa === null) errors.amount = "price";
  if (credits !== null && credits < 0 && !note) errors.note = "reason";
  return Object.keys(errors).length ? { ok: false, errors } : { ok: true, data: { credits: credits!, amountPaisa: credits! > 0 ? amountPaisa! : 0, note } };
}
