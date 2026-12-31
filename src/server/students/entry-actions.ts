"use server";
// T28, the families' side, on the school's website without logging in. Open actions (listed in
// auth/write-guard.test.ts): the checks are in the service — the form is on, the school may save,
// the limits, one child once. A success returns the token and the form opens the copy itself (no
// redirect() from a public action, see CLAUDE.md).
import { randomBytes } from "node:crypto";
import { cookies, headers } from "next/headers";
import { requireSchool } from "@/lib/tenant";
import { isBot } from "@/server/admission/admission-schema";
import { forSchool } from "@/server/db/school-db";
import { findEntry, formByCode, submitEntry, updateEntry, type EntryResult } from "./entries";
import { entryValues, type EntryValues } from "./entry-schema";
import { DEVICE_COOKIE, DEVICE_RE } from "./entry-guard";
import { type CodeCheck, type CodeRequest, requestEntryCode, verifyEntryCode } from "./entry-phone";

export type EntryState = { error?: string; errors?: Record<string, string>; values?: EntryValues; photo?: string; token?: string; entryNo?: number; at?: number };
export type FindEntryState = { error?: "notFound"; values?: { no: string; phone: string }; token?: string; at?: number };

async function clientIp(): Promise<string | null> {
  const h = await headers();
  const ip = (h.get("x-real-ip") ?? h.get("x-forwarded-for")?.split(",").at(-1) ?? "").trim();
  return ip ? ip.slice(0, 45) : null;
}

/** The phone's mark (T28.9): made on its first send and kept a year; the limits and the office's "everything from this phone" read it. */
async function deviceMark(): Promise<string> {
  const jar = await cookies();
  const now = jar.get(DEVICE_COOKIE)?.value ?? "";
  if (DEVICE_RE.test(now)) return now;
  const made = randomBytes(18).toString("base64url");
  jar.set(DEVICE_COOKIE, made, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 365 * 24 * 3600 });
  return made;
}

const proofOf = (f: FormData) => String(f.get("phoneProof") ?? "").slice(0, 80);

const answer = (r: EntryResult, f: FormData): EntryState =>
  r.ok ? { token: r.token, entryNo: r.entryNo, at: Date.now() } : { error: r.error, errors: r.errors, values: entryValues(f), photo: String(f.get("photo") ?? ""), at: Date.now() };

/** Bound with the code of the class's link. */
export async function sendEntryAction(code: string, _prev: EntryState, f: FormData): Promise<EntryState> {
  const school = await requireSchool();
  const sdb = forSchool(school.id);
  const form = await formByCode(sdb, code);
  if (!form || isBot(f)) return answer({ ok: false, error: "closed" }, f);
  return answer(await submitEntry(sdb, school.id, form, entryValues(f), String(f.get("photo") ?? ""), { family: true, ip: await clientIp(), device: await deviceMark(), proof: proofOf(f) }, new Date()), f);
}

/** Bound with the token of the family's own copy. */
export async function correctEntryAction(token: string, _prev: EntryState, f: FormData): Promise<EntryState> {
  const school = await requireSchool();
  if (isBot(f)) return answer({ ok: false, error: "closed" }, f);
  return answer(await updateEntry(forSchool(school.id), school.id, { token }, entryValues(f), String(f.get("photo") ?? ""), { family: true, proof: proofOf(f) }, new Date()), f);
}

export async function findEntryAction(_prev: FindEntryState, f: FormData): Promise<FindEntryState> {
  const school = await requireSchool();
  const values = { no: String(f.get("no") ?? "").slice(0, 20), phone: String(f.get("phone") ?? "").slice(0, 30) };
  const token = await findEntry(forSchool(school.id), values.no, values.phone);
  return token ? { token, at: Date.now() } : { error: "notFound", values, at: Date.now() };
}

/** T28.9: an SMS code to the guardian's mobile, for a class form that proves it. Bound with the form's code. */
export async function sendEntryCodeAction(code: string, phone: string): Promise<CodeRequest> {
  const school = await requireSchool();
  const sdb = forSchool(school.id);
  const form = await formByCode(sdb, code);
  if (!form) return { ok: false, error: "closed" };
  return requestEntryCode(sdb, school.id, form, String(phone).slice(0, 30), await clientIp());
}

/** T28.9: the code typed; a right one returns the proof the form sends. */
export async function checkEntryCodeAction(code: string, phone: string, typed: string): Promise<CodeCheck> {
  const school = await requireSchool();
  const sdb = forSchool(school.id);
  const form = await formByCode(sdb, code);
  if (!form) return { ok: false, error: "invalid" };
  return verifyEntryCode(sdb, school.id, form, String(phone).slice(0, 30), String(typed).slice(0, 20));
}
