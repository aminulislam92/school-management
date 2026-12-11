// The SMS log's filters from the address (?purpose=ABSENT&status=FAILED&q=01711&page=2&month=2026-11).
// Pure: never throws, anything odd is ignored.
import { normalizeBdPhone, toEnglishDigits } from "@/lib/bangla";

export const LOG_PURPOSES = ["ABSENT", "RECEIPT", "RESULT", "DUE_REMINDER", "BULK", "NOTICE", "ADMISSION", "STAFF", "ATTENDANCE", "OTP", "SYSTEM"] as const;
export const LOG_STATUSES = ["QUEUED", "SENDING", "SENT", "DELIVERED", "FAILED", "CANCELLED"] as const;
export const LOG_PAGE_SIZE = 50;

export type LogQuery = { purpose: (typeof LOG_PURPOSES)[number] | null; status: (typeof LOG_STATUSES)[number] | null; phone: string | null; month: string | null; page: number };

type Params = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export function parseLogParams(p: Params): LogQuery {
  const purpose = one(p.purpose);
  const status = one(p.status);
  const month = toEnglishDigits(one(p.month)).trim();
  const page = Number(toEnglishDigits(one(p.page)));
  return {
    purpose: (LOG_PURPOSES as readonly string[]).includes(purpose) ? (purpose as LogQuery["purpose"]) : null,
    status: (LOG_STATUSES as readonly string[]).includes(status) ? (status as LogQuery["status"]) : null,
    // a whole number, or at least 4 digits of one ("…0001")
    phone: normalizeBdPhone(one(p.q)) ?? (/^\d{4,11}$/.test(toEnglishDigits(one(p.q)).replace(/[\s-]/g, "")) ? toEnglishDigits(one(p.q)).replace(/[\s-]/g, "") : null),
    month: /^20\d\d-(0[1-9]|1[0-2])$/.test(month) ? month : null,
    page: Number.isInteger(page) && page >= 1 && page <= 10_000 ? page : 1,
  };
}

export function logHref(q: LogQuery, change: Partial<LogQuery> = {}) {
  const x = { ...q, page: 1, ...change };
  const sp = new URLSearchParams();
  if (x.purpose) sp.set("purpose", x.purpose);
  if (x.status) sp.set("status", x.status);
  if (x.phone) sp.set("q", x.phone);
  if (x.month) sp.set("month", x.month);
  if (x.page > 1) sp.set("page", String(x.page));
  const s = sp.toString();
  return `/admin/sms/logs${s ? `?${s}` : ""}`;
}
