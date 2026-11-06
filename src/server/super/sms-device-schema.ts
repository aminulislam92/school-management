// The /super/sms/devices forms, read and checked. No database here (the client forms import the lists).
import { normalizeBdPhone, toEnglishDigits } from "@/lib/bangla";
import { operatorOf } from "@/server/sms/sim-picker";
import { takaToPaisa } from "./sms-schema";

export const OPERATORS = ["GP", "ROBI", "BANGLALINK", "TELETALK"] as const;
export type Operator = (typeof OPERATORS)[number];

const text = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const int = (raw: string) => {
  const s = toEnglishDigits(raw);
  return /^\d{1,5}$/.test(s) ? Number(s) : null;
};

export type DeviceInput = { name: string; externalId: string };
export function parseDeviceForm(f: FormData): { ok: true; data: DeviceInput } | { ok: false; errors: Record<string, string> } {
  const name = text(f, "name");
  const externalId = text(f, "externalId");
  const errors: Record<string, string> = {};
  if (!name) errors.name = "required";
  else if (name.length > 60) errors.name = "long";
  if (!externalId) errors.externalId = "required";
  else if (!/^[A-Za-z0-9_-]{4,64}$/.test(externalId)) errors.externalId = "deviceId";
  return Object.keys(errors).length ? { ok: false, errors } : { ok: true, data: { name, externalId } };
}

export type SimInput = { slot: 1 | 2; phone: string; operator: Operator; dailyLimit: number; perMinute: number; costPaisa: number };
export function parseSimForm(f: FormData): { ok: true; data: SimInput } | { ok: false; errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  const slot = Number(text(f, "slot"));
  if (slot !== 1 && slot !== 2) errors.slot = "slot";
  const phone = normalizeBdPhone(text(f, "phone"));
  if (!phone) errors.phone = "phone";
  const op = text(f, "operator") || (phone ? (operatorOf(phone) ?? "") : "");
  if (!(OPERATORS as readonly string[]).includes(op)) errors.operator = "operator";
  const dailyLimit = int(text(f, "dailyLimit"));
  if (dailyLimit === null || dailyLimit < 1 || dailyLimit > 2000) errors.dailyLimit = "dailyLimit";
  const perMinute = int(text(f, "perMinute"));
  if (perMinute === null || perMinute < 1 || perMinute > 60) errors.perMinute = "perMinute";
  const costPaisa = takaToPaisa(text(f, "cost") || "0");
  if (costPaisa === null) errors.cost = "cost";
  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, data: { slot: slot as 1 | 2, phone: phone!, operator: op as Operator, dailyLimit: dailyLimit!, perMinute: perMinute!, costPaisa: costPaisa! } };
}
