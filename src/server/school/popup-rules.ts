// The website's pop-up messages (T20), no database: the form's rules, which one shows now, and
// where each stands for the admin's list. The pages, the editor and the tests share it.
import { z } from "zod";
import { isYmd } from "@/lib/dates";

export const MAX_POPUPS = 10;
/** Seconds before a pop-up closes by itself (0: only by hand). */
export const AUTO_CLOSE_CHOICES = [0, 5, 8, 10, 15, 20, 30] as const;
export const DEFAULT_AUTO_CLOSE = 8;

/** "2026-12-05T10:00" (a datetime-local box, Dhaka time) → the moment; "" → null. */
const localTime = (field: string) =>
  z
    .string()
    .trim()
    .refine((s) => s === "" || (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(s) && isYmd(s.slice(0, 10)) && Number(s.slice(11, 13)) < 24 && Number(s.slice(14)) < 60), { message: field })
    .transform((s) => (s ? new Date(`${s}:00.000+06:00`) : null));

/** The date-time box's value for a moment, in Dhaka time ("" for none). */
export const popupLocalInput = (d: Date | null) => (d ? new Date(d.getTime() + 6 * 3600_000).toISOString().slice(0, 16) : "");

/** A page of this site ("/admission", not "//evil.com") or a full web address. */
const isLink = (s: string) => (/^\/(?!\/)[^\s]*$/.test(s) || /^https?:\/\/[^\s/$.?#].[^\s]*$/i.test(s)) && s.length <= 300;

const oneLine = (max: number, message: string) => z.string().transform((s) => s.trim().replace(/\s+/g, " ")).pipe(z.string().max(max, { message }));

export const PopupInput = z
  .object({
    // may be empty: a pop-up can be a picture alone (the picture goes up after the first save)
    title: oneLine(100, "title").refine((s) => s === "" || s.length >= 2, { message: "title" }),
    body: z.string().transform((s) => s.split(/\r?\n/).map((l) => l.trim().replace(/\s+/g, " ")).filter(Boolean).join("\n")).pipe(z.string().max(400, { message: "body" })).transform((s) => s || null),
    linkLabel: oneLine(40, "linkLabel").transform((s) => s || null),
    linkUrl: z.string().trim().refine((s) => s === "" || isLink(s), { message: "linkUrl" }).transform((s) => s || null),
    startsAt: localTime("startsAt"),
    endsAt: localTime("endsAt"),
    autoCloseSec: z.coerce.number().refine((n) => (AUTO_CLOSE_CHOICES as readonly number[]).includes(n), { message: "autoCloseSec" }),
    everyPage: z.boolean(),
    isActive: z.boolean(),
  })
  .superRefine((v, ctx) => {
    if (v.startsAt && v.endsAt && v.endsAt <= v.startsAt) ctx.addIssue({ code: "custom", path: ["endsAt"], message: "endsBeforeStart" });
    if (v.linkLabel && !v.linkUrl) ctx.addIssue({ code: "custom", path: ["linkUrl"], message: "linkMissing" });
  });
export type PopupInput = z.infer<typeof PopupInput>;

export const POPUP_FIELDS = ["title", "body", "linkLabel", "linkUrl", "startsAt", "endsAt", "autoCloseSec"] as const;

export function parsePopupForm(f: FormData) {
  const get = (k: string) => String(f.get(k) ?? "");
  return PopupInput.safeParse({
    title: get("title"), body: get("body"), linkLabel: get("linkLabel"), linkUrl: get("linkUrl"),
    startsAt: get("startsAt"), endsAt: get("endsAt"), autoCloseSec: get("autoCloseSec") || DEFAULT_AUTO_CLOSE,
    everyPage: f.get("everyPage") === "on", isActive: f.get("isActive") === "on",
  });
}

type Timed = { isActive: boolean; startsAt: Date | null; endsAt: Date | null };
export type PopupState = "on" | "scheduled" | "ended" | "off";

/** Where a pop-up stands now: switched off, waiting for its start, past its end, or showing. */
export function popupState(p: Timed, now: Date): PopupState {
  if (!p.isActive) return "off";
  if (p.startsAt && p.startsAt > now) return "scheduled";
  if (p.endsAt && p.endsAt <= now) return "ended";
  return "on";
}

/** The ones to show on this page now, in the school's order — one after another (home page: all showing ones; other pages: those for every page). */
export function activePopups<T extends Timed & { everyPage: boolean }>(rows: readonly T[], now: Date, onHome: boolean): T[] {
  return rows.filter((p) => popupState(p, now) === "on" && (onHome || p.everyPage));
}

/** The first of them (null: none). */
export function activePopup<T extends Timed & { everyPage: boolean }>(rows: readonly T[], now: Date, onHome: boolean): T | null {
  return activePopups(rows, now, onHome)[0] ?? null;
}

/** Has it anything to show? (a title, words or a picture: one saved without a title waits for its picture) */
export const popupHasContent = (p: { title: string; body: string | null; imageUrl: string | null }) => !!(p.title || p.body || p.imageUrl);
