// How many SMS "parts" a message takes (US-8.2), so the page can show the credits before
// sending. Pure functions, no database and no "server-only": the bulk-SMS form uses them too.
//
//   GSM-7 (plain English)   one part 160 characters; longer → parts of 153
//                           ^ { } [ ] ~ \ | € and the form feed take 2 (an escape + the char)
//   Unicode (any Bangla)    one part 70; longer → parts of 67
//                           emoji and other characters outside the BMP take 2
// A single Bangla letter (or ৳) switches the whole message to Unicode. A character is never
// split across two parts (phones join parts at character borders), so the count is done by
// filling parts one character at a time, not by dividing.
export type SmsEncoding = "GSM7" | "UCS2";

// The GSM 03.38 basic set, and the extension table (2 septets each).
const GSM_BASIC =
  "@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞ\u001bÆæßÉ !\"#¤%&'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà";
const GSM_EXTENDED = "^{}\\[~]|€\f";
const BASIC = new Set(GSM_BASIC);
const EXTENDED = new Set(GSM_EXTENDED);

export const LIMITS = { GSM7: { single: 160, multi: 153 }, UCS2: { single: 70, multi: 67 } } as const;
/** No message may need more parts than this (providers refuse longer ones). */
export const MAX_PARTS = 10;

export function smsEncoding(text: string): SmsEncoding {
  for (const ch of text) if (!BASIC.has(ch) && !EXTENDED.has(ch)) return "UCS2";
  return "GSM7";
}

/** What one character costs: GSM septets, or UTF-16 code units. */
const cost = (ch: string, enc: SmsEncoding) => (enc === "GSM7" ? (EXTENDED.has(ch) ? 2 : 1) : ch.length);

export type SmsParts = {
  encoding: SmsEncoding;
  units: number; // characters as the network counts them
  parts: number; // 0 for an empty message
  perPart: number; // the limit that applies (160/153/70/67)
  left: number; // room left in the last part
};

export function smsParts(text: string): SmsParts {
  const encoding = smsEncoding(text);
  const { single, multi } = LIMITS[encoding];
  const chars = [...text]; // by code point: an emoji is one character
  const units = chars.reduce((s, ch) => s + cost(ch, encoding), 0);
  if (units === 0) return { encoding, units, parts: 0, perPart: single, left: single };
  if (units <= single) return { encoding, units, parts: 1, perPart: single, left: single - units };
  let parts = 1;
  let used = 0;
  for (const ch of chars) {
    const c = cost(ch, encoding);
    if (used + c > multi) {
      parts++;
      used = 0;
    }
    used += c;
  }
  return { encoding, units, parts, perPart: multi, left: multi - used };
}

/**
 * Fill a template: "{student_name} ({class})" with { student_name: "রহিম", class: "ষষ্ঠ" }.
 * Unknown placeholders stay as they are and are listed in `missing`, so a typo in a template
 * is seen in the preview instead of reaching a guardian as "{studnt_name}".
 */
export function fillTemplate(body: string, vars: Readonly<Record<string, string | number | null | undefined>>): { text: string; missing: string[] } {
  const missing = new Set<string>();
  const text = body.replace(/\{([a-z_]+)\}/g, (all, key: string) => {
    const v = vars[key];
    if (v === undefined || v === null) {
      missing.add(key);
      return all;
    }
    return String(v);
  });
  return { text, missing: [...missing] };
}
