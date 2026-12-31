"use server";
// T28, the families' side, on the school's website without logging in. Open actions (listed in
// auth/write-guard.test.ts): the checks are in the service — the form is on, the school may save,
// the limits, one child once. A success returns the token and the form opens the copy itself (no
// redirect() from a public action, see CLAUDE.md).
import { headers } from "next/headers";
import { requireSchool } from "@/lib/tenant";
import { isBot } from "@/server/admission/admission-schema";
import { forSchool } from "@/server/db/school-db";
import { findEntry, formByCode, submitEntry, updateEntry, type EntryResult } from "./entries";
import { entryValues, type EntryValues } from "./entry-schema";

export type EntryState = { error?: string; errors?: Record<string, string>; values?: EntryValues; photo?: string; token?: string; entryNo?: number; at?: number };
export type FindEntryState = { error?: "notFound"; values?: { no: string; phone: string }; token?: string; at?: number };

async function clientIp(): Promise<string | null> {
  const h = await headers();
  const ip = (h.get("x-real-ip") ?? h.get("x-forwarded-for")?.split(",").at(-1) ?? "").trim();
  return ip ? ip.slice(0, 45) : null;
}

const answer = (r: EntryResult, f: FormData): EntryState =>
  r.ok ? { token: r.token, entryNo: r.entryNo, at: Date.now() } : { error: r.error, errors: r.errors, values: entryValues(f), photo: String(f.get("photo") ?? ""), at: Date.now() };

/** Bound with the code of the class's link. */
export async function sendEntryAction(code: string, _prev: EntryState, f: FormData): Promise<EntryState> {
  const school = await requireSchool();
  const sdb = forSchool(school.id);
  const form = await formByCode(sdb, code);
  if (!form || isBot(f)) return answer({ ok: false, error: "closed" }, f);
  return answer(await submitEntry(sdb, school.id, form, entryValues(f), String(f.get("photo") ?? ""), { family: true, ip: await clientIp() }, new Date()), f);
}

/** Bound with the token of the family's own copy. */
export async function correctEntryAction(token: string, _prev: EntryState, f: FormData): Promise<EntryState> {
  const school = await requireSchool();
  if (isBot(f)) return answer({ ok: false, error: "closed" }, f);
  return answer(await updateEntry(forSchool(school.id), school.id, { token }, entryValues(f), String(f.get("photo") ?? ""), { family: true }, new Date()), f);
}

export async function findEntryAction(_prev: FindEntryState, f: FormData): Promise<FindEntryState> {
  const school = await requireSchool();
  const values = { no: String(f.get("no") ?? "").slice(0, 20), phone: String(f.get("phone") ?? "").slice(0, 30) };
  const token = await findEntry(forSchool(school.id), values.no, values.phone);
  return token ? { token, at: Date.now() } : { error: "notFound", values, at: Date.now() };
}
