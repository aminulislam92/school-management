"use server";
// The website's result search form (/results): checks the sum, the address's limit and the
// school's switch, then finds the one result (public-results.ts). Every answer carries a new sum.
import { headers } from "next/headers";
import { getCurrentSchool } from "@/lib/tenant";
import { forSchool } from "@/server/db/school-db";
import { findPublicResult, publicResultsSettings, type PublicResult } from "./public-results";
import { captchaOk, lookupAllowed, marksheetCode, newCaptcha, parseLookup, type LookupField } from "./public-results-rules";

export type Captcha = { a: number; b: number; token: string };
export type LookupState = {
  captcha: Captcha;
  values?: Record<string, string>;
  errors?: Partial<Record<LookupField, true>>;
  error?: "off" | "tooMany" | "answer" | "notFound" | "section";
  result?: PublicResult;
  marksheet?: string; // the signed code for /results/marksheet/<code>, when the school shows marks
  at?: number;
};

const FIELDS = ["batch", "section", "roll", "dob", "answer", "token"] as const;

export async function lookupResultAction(_prev: LookupState, formData: FormData): Promise<LookupState> {
  const now = new Date();
  const school = await getCurrentSchool();
  if (!school || school.status !== "ACTIVE") return { captcha: { a: 0, b: 0, token: "" }, error: "off", at: now.getTime() };
  const sdb = forSchool(school.id);
  const captcha = newCaptcha(school.id, now);
  const raw = Object.fromEntries(FIELDS.map((k) => [k, String(formData.get(k) ?? "").slice(0, 40)]));
  const values = { batch: raw.batch, section: raw.section, roll: raw.roll, dob: raw.dob }; // never the answer back
  const done = (s: Omit<LookupState, "captcha" | "values" | "at">): LookupState => ({ captcha, values, at: now.getTime(), ...s });

  const settings = await publicResultsSettings(sdb);
  if (!settings.on) return done({ error: "off" });
  const h = await headers();
  const ip = (h.get("x-real-ip") ?? h.get("x-forwarded-for")?.split(",").at(-1) ?? "").trim() || "unknown";
  if (!lookupAllowed(`${school.id}:${ip}`, now.getTime())) return done({ error: "tooMany" });

  const parsed = parseLookup(raw, settings.needDob);
  if (!parsed.ok) return done({ errors: parsed.errors });
  if (!captchaOk(school.id, parsed.input.token, parsed.input.answer, now)) return done({ errors: { answer: true }, error: "answer" });

  const found = await findPublicResult(sdb, parsed.input, settings, now);
  if (!found.ok) return done({ error: found.error });
  return done({ result: found.result, marksheet: settings.showMarks ? marksheetCode(school.id, found.result.resultId, now) : undefined });
}
