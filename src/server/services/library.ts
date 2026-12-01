// The library's rules (T16.2), no database — the settings form, card issuing and the tests use them.
//   Cards: LIB-YYYY-NNNN, one ACTIVE card per person; valid to the end of the holder's session or for
//   a number of months; expired is worked out from the date. Limits: per class (or the school's
//   student limit), and one for staff. Fees and fines are Decimal text ("20.00"), never floats.
import { toEnglishDigits } from "@/lib/bangla";
import { addDays, addMonths } from "@/lib/dates";
import { parseAmount } from "@/lib/money";

export const CARD_MODES = ["SEPARATE", "ID_CARD"] as const;
export const CARD_VALIDITY = ["SESSION", "MONTHS"] as const;
export const CARD_STATUSES = ["ACTIVE", "LOST", "CANCELLED", "REPLACED"] as const;
export type CardMode = (typeof CARD_MODES)[number];
export type CardValidity = (typeof CARD_VALIDITY)[number];
export type CardStatus = (typeof CARD_STATUSES)[number];

export type LibrarySettings = {
  cardMode: CardMode; validity: CardValidity; validityMonths: number;
  cardFee: string; lostCardFee: string;
  studentLimit: number; classLimits: Record<string, number>; staffLimit: number;
  studentLoanDays: number; staffLoanDays: number; finePerDay: string; staffFinePerDay: string;
  overdueBlocks: boolean;
};

export const LIBRARY_DEFAULTS: LibrarySettings = {
  cardMode: "SEPARATE", validity: "SESSION", validityMonths: 12, cardFee: "0.00", lostCardFee: "0.00",
  studentLimit: 2, classLimits: {}, staffLimit: 5, studentLoanDays: 14, staffLoanDays: 30, finePerDay: "0.00", staffFinePerDay: "0.00", overdueBlocks: true,
};

export type LibrarySettingsField = keyof LibrarySettings | `class:${number}`;

const int = (raw: string | null, min: number, max: number) => {
  const s = toEnglishDigits((raw ?? "").trim());
  const n = Number(s);
  return /^\d{1,4}$/.test(s) && n >= min && n <= max ? n : null;
};
const money = (raw: string | null) => {
  const a = parseAmount(raw ?? "");
  return a === null ? null : a || "0.00";
};

/**
 * The settings form. `classIds`: the school's classes; a class's own limit (`class:<id>`) may be
 * left empty (the school's student limit then holds).
 */
export function parseLibrarySettings(get: (k: string) => string | null, classIds: readonly number[]): { ok: true; value: LibrarySettings } | { ok: false; error: LibrarySettingsField } {
  const cardMode = get("cardMode") as CardMode;
  if (!CARD_MODES.includes(cardMode)) return { ok: false, error: "cardMode" };
  const validity = get("validity") as CardValidity;
  if (!CARD_VALIDITY.includes(validity)) return { ok: false, error: "validity" };
  const validityMonths = int(get("validityMonths"), 1, 60);
  if (validityMonths === null) return { ok: false, error: "validityMonths" };
  const out: Partial<LibrarySettings> = { cardMode, validity, validityMonths, overdueBlocks: get("overdueBlocks") === "on" };
  for (const k of ["cardFee", "lostCardFee", "finePerDay", "staffFinePerDay"] as const) {
    const v = money(get(k));
    if (v === null) return { ok: false, error: k };
    out[k] = v;
  }
  for (const [k, min, max] of [["studentLimit", 0, 50], ["staffLimit", 0, 50], ["studentLoanDays", 1, 365], ["staffLoanDays", 1, 365]] as const) {
    const v = int(get(k), min, max);
    if (v === null) return { ok: false, error: k };
    out[k] = v;
  }
  const classLimits: Record<string, number> = {};
  for (const id of classIds) {
    const raw = (get(`class:${id}`) ?? "").trim();
    if (!raw) continue;
    const v = int(raw, 0, 50);
    if (v === null) return { ok: false, error: `class:${id}` };
    classLimits[String(id)] = v;
  }
  return { ok: true, value: { ...(out as LibrarySettings), classLimits } };
}

/** The stored row (Decimals, Json) → settings; missing row → the defaults. */
export function settingsFromRow(row: null | { cardMode: string; validity: string; validityMonths: number; cardFee: { toFixed(n: number): string }; lostCardFee: { toFixed(n: number): string }; studentLimit: number; classLimits: unknown; staffLimit: number; studentLoanDays: number; staffLoanDays: number; finePerDay: { toFixed(n: number): string }; staffFinePerDay: { toFixed(n: number): string }; overdueBlocks: boolean }): LibrarySettings {
  if (!row) return LIBRARY_DEFAULTS;
  const limits: Record<string, number> = {};
  if (row.classLimits && typeof row.classLimits === "object") {
    for (const [k, v] of Object.entries(row.classLimits as Record<string, unknown>)) if (/^\d+$/.test(k) && Number.isInteger(v) && (v as number) >= 0) limits[k] = v as number;
  }
  return {
    cardMode: (CARD_MODES as readonly string[]).includes(row.cardMode) ? (row.cardMode as CardMode) : "SEPARATE",
    validity: (CARD_VALIDITY as readonly string[]).includes(row.validity) ? (row.validity as CardValidity) : "SESSION",
    validityMonths: row.validityMonths, cardFee: row.cardFee.toFixed(2), lostCardFee: row.lostCardFee.toFixed(2),
    studentLimit: row.studentLimit, classLimits: limits, staffLimit: row.staffLimit, studentLoanDays: row.studentLoanDays, staffLoanDays: row.staffLoanDays,
    finePerDay: row.finePerDay.toFixed(2), staffFinePerDay: row.staffFinePerDay.toFixed(2), overdueBlocks: row.overdueBlocks,
  };
}

/** How many books at a time: the class's own limit, else the school's; staff their own. */
export const borrowLimit = (s: Pick<LibrarySettings, "studentLimit" | "classLimits" | "staffLimit">, who: { kind: "student"; classId: number | null } | { kind: "staff" }) =>
  who.kind === "staff" ? s.staffLimit : (who.classId !== null ? s.classLimits[String(who.classId)] : undefined) ?? s.studentLimit;

/** "LIB-2026-0007"; after 9999 it simply grows. */
export const formatCardNumber = (year: number, n: number) => `LIB-${year}-${String(n).padStart(4, "0")}`;
export const cardCounterKey = (year: number) => `libcard:${year}`;

/**
 * When a card issued on `issuedOn` ends: the holder's session end (when it hasn't passed), or
 * `validityMonths` later (the day before the same date). No session end → months.
 */
export function cardExpiry(issuedOn: string, s: Pick<LibrarySettings, "validity" | "validityMonths">, sessionEnd: string | null): string {
  if (s.validity === "SESSION" && sessionEnd && sessionEnd >= issuedOn) return sessionEnd;
  return addDays(addMonths(issuedOn, s.validityMonths), -1);
}

/** What a card is today: its status, or EXPIRED for an active card past its end. */
export const cardState = (c: { status: string; expiresOn: string }, today: string): CardStatus | "EXPIRED" =>
  c.status === "ACTIVE" && c.expiresOn < today ? "EXPIRED" : (c.status as CardStatus);

/** A card may be renewed this many days before its end (months validity). */
export const RENEW_WINDOW_DAYS = 30;

/**
 * May a card be renewed today? The new end must be later; with months validity only once it has
 * ended or is within RENEW_WINDOW_DAYS of ending (else every renewal would just add a few days).
 * With session validity, whenever it reaches a later session's end (after promotion).
 */
export function renewDue(currentEnd: string, newEnd: string, today: string, validity: CardValidity): boolean {
  if (newEnd <= currentEnd) return false;
  return validity === "SESSION" || addDays(today, RENEW_WINDOW_DAYS) >= currentEnd;
}

// ── T16.5 lending ───────────────────────────────────────────────────────

/** The day a book lent today is due back. */
export const dueDateFor = (issuedOn: string, loanDays: number) => addDays(issuedOn, loanDays);

/** Days late on `day` (0 if not late). */
export function lateDaysOn(dueOn: string, day: string): number {
  const ms = new Date(`${day}T00:00:00Z`).getTime() - new Date(`${dueOn}T00:00:00Z`).getTime();
  return Math.max(0, Math.round(ms / 86_400_000));
}

/** The fine: days × the rate, in paisa then back to "12.50" (no floats). */
export function fineFor(lateDays: number, perDay: string): string {
  const [w, f = ""] = perDay.split(".");
  const paisa = Number(w) * 100 + Number((f + "00").slice(0, 2));
  const total = paisa * Math.max(0, lateDays);
  return `${Math.floor(total / 100)}.${String(total % 100).padStart(2, "0")}`;
}

export type LendCheck = {
  cardState: CardStatus | "EXPIRED" | "NONE";
  member: boolean; // studying / working here now
  copyStatus: string; // the copy's status
  bookActive: boolean;
  out: number; // books with them now
  limit: number;
  late: number; // of those, past due
  overdueBlocks: boolean;
};
export type LendRefusal = "notMember" | "noCard" | "expired" | "lost" | "notAvailable" | "limit" | "overdue";

/** May this book go out on this card now? Refusals in the order to fix them; a late book only warns when the school says so. */
export function lendCheck(c: LendCheck): { ok: true; warnings: "overdue"[] } | { ok: false; reasons: LendRefusal[] } {
  const reasons: LendRefusal[] = [];
  if (!c.member) reasons.push("notMember");
  if (c.cardState === "NONE" || c.cardState === "CANCELLED" || c.cardState === "REPLACED") reasons.push("noCard");
  else if (c.cardState === "LOST") reasons.push("lost");
  else if (c.cardState === "EXPIRED") reasons.push("expired");
  if (c.copyStatus !== "AVAILABLE" || !c.bookActive) reasons.push("notAvailable");
  if (c.out >= c.limit) reasons.push("limit");
  if (c.late > 0 && c.overdueBlocks) reasons.push("overdue");
  if (reasons.length) return { ok: false, reasons };
  return { ok: true, warnings: c.late > 0 ? ["overdue"] : [] };
}
