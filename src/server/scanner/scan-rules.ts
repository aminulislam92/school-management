// Mobile scanner: the rules without a database (unit-tested). No server-only imports: the phone's
// and the computer's client components use these too.

/** How long a computer's QR (and the phones on it) keeps working. */
export const PAIRING_HOURS = 12;
/** Phones one computer may have. */
export const MAX_PHONES = 10;
/** Codes one phone may send per minute (a person scans a few; more means something is wrong). */
export const MAX_SCANS_PER_MINUTE = 60;
/** The same code from the same phone this soon again is the camera seeing it twice, not a new scan. */
export const SAME_CODE_MS = 2500;
export const CODE_MAX = 200;

/** A scanned text as we keep it: one line, printable, trimmed; null when nothing is left. */
export function cleanCode(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const v = raw.replace(/[\u0000-\u001f\u007f]+/g, " ").trim();
  if (!v || v.length > CODE_MAX) return null;
  return v;
}

/** A short name for a phone from its browser ("Android · Chrome", "iPhone · Safari"). */
export function phoneName(userAgent: string | null | undefined, given?: string | null): string {
  const own = (given ?? "").replace(/\s+/g, " ").trim().slice(0, 60);
  if (own) return own;
  const ua = userAgent ?? "";
  const device = /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) ? "iPad" : /Android/.test(ua) ? "Android" : "Phone";
  const browser = /EdgA?\//.test(ua) ? "Edge" : /SamsungBrowser/.test(ua) ? "Samsung Internet" : /CriOS|Chrome\//.test(ua) ? "Chrome" : /FxiOS|Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "Browser";
  return `${device} · ${browser}`;
}

export type ScanTarget =
  | { kind: "studentCode"; code: string }
  | { kind: "studentId"; id: number }
  | { kind: "receiptNo"; receiptNo: string }
  | { kind: "receiptCheck"; code: string }
  | { kind: "text"; text: string };

/**
 * A receipt number as its barcode: digits only, so Code 128 packs two in a bar (a third of the
 * width of "R-2026-00012", wider bars that a phone camera and a cheap printer manage), with a "9"
 * in front so it is never read as a student code: R-2026-00012 → "9202600012".
 */
export function receiptBarcodeText(receiptNo: string): string {
  const m = /^R-(\d{4})-(\d+)$/.exec(receiptNo);
  return m ? `9${m[1]}${m[2]}` : receiptNo;
}

/**
 * What a scanned text points to: the ID card's barcode is the student code ("2026-0001"),
 * (printed without the dash: "20260001"), the QR on its back is the profile address (".../admin/students/123").
 * A receipt's barcode is its number ("9202600012", or typed "R-2026-00012"); its QR is the check page (".../r/12-abc…").
 * Anything else is text.
 */
export function readScan(code: string): ScanTarget {
  const v = code.trim();
  const rb = /^9((?:19|20)\d{2})(\d{5,6})$/.exec(v);
  if (rb) return { kind: "receiptNo", receiptNo: `R-${rb[1]}-${rb[2]}` };
  const rn = /^R-(\d{4})-(\d{1,6})$/i.exec(v);
  if (rn) return { kind: "receiptNo", receiptNo: `R-${rn[1]}-${rn[2].padStart(5, "0")}` };
  const check = /^https?:\/\/[^/\s]+\/r\/([1-9]\d{0,9}-[A-Za-z0-9_-]{12})\/?(?:[?#].*)?$/.exec(v);
  if (check) return { kind: "receiptCheck", code: check[1] };
  const sc = /^(\d{4})-(\d{1,6})$/.exec(v);
  if (sc) return { kind: "studentCode", code: `${sc[1]}-${sc[2].padStart(4, "0")}` };
  const digits = /^((?:19|20)\d{2})(\d{4,6})$/.exec(v); // the card's barcode: the code without its dash
  if (digits) return { kind: "studentCode", code: `${digits[1]}-${digits[2]}` };
  const url = /^https?:\/\/[^/\s]+\/admin\/students\/(\d{1,9})\/?(?:[?#].*)?$/i.exec(v);
  if (url) return { kind: "studentId", id: Number(url[1]) };
  return { kind: "text", text: v };
}

/** A resolved scan as the computer gets it. */
export type ScanMessage = {
  id: number;
  code: string;
  phone: string;
  at: string;
  /** the student it points to in this school (and that this user may open), if any */
  student: { id: number; code: string; name: string } | null;
  /** the receipt it points to in this school (for users who take fees), if any */
  receipt?: { id: number; receiptNo: string; name: string } | null;
};

/** Where the computer goes for a scan, by the page it is on; null = stay (type it into the focused box). */
export function scanHref(pathname: string, s: ScanMessage, can: { fees: boolean }): string | null {
  if (s.receipt && can.fees) return `/admin/fees/payments/${s.receipt.id}`; // a receipt opens itself, on any page
  if (pathname === "/admin/library" || pathname.startsWith("/admin/library/")) return "/admin/library/desk"; // T16.5: in the library, a scan belongs at the desk
  if (!s.student) return null;
  if (can.fees && (pathname === "/admin/fees/collect" || pathname.startsWith("/admin/fees/collect/"))) {
    return `/admin/fees/collect?q=${encodeURIComponent(s.student.code)}`;
  }
  return `/admin/students/${s.student.id}`;
}
