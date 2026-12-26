// The search box on a school's website — the rules, no database (shared by the search, the
// suggestions box and the tests): the words of a query, the same number in Bangla and English
// digits (২০২৬ = 2026), the bits of a text to show bold, a short piece of a long text around the
// first match, and the site's own pages a query names ("যোগাযোগ", "result").
export const SEARCH_MIN = 2;
export const SEARCH_MAX = 60;
const MAX_TERMS = 5;

const BN = "০১২৩৪৫৬৭৮৯";
const toBn = (s: string) => s.replace(/[0-9]/g, (d) => BN[Number(d)]);
const toEn = (s: string) => s.replace(/[০-৯]/g, (d) => String(BN.indexOf(d)));

/**
 * The words to look for: spaces and punctuation split them, LIKE's own signs (% _ \) are dropped,
 * at most 5, each at least 2 characters (or a single digit-free letter of a longer query is let go).
 * null: too short or too long to search.
 */
export function searchTerms(raw: string): string[] | null {
  const q = raw.normalize("NFC").replace(/[%_\\]/g, " ").replace(/\s+/g, " ").trim();
  if ([...q].length < SEARCH_MIN || [...q].length > SEARCH_MAX) return null;
  const words = [...new Set(q.split(/[\s,.;:!?()"'“”‘’।|/-]+/).filter((w) => [...w].length >= 2 || /[0-9০-৯]/.test(w)))].slice(0, MAX_TERMS);
  return words.length ? words : null;
}

/** A word and its other-digit twin ("২০২৬" → ["২০২৬", "2026"]). */
export function termVariants(term: string): string[] {
  return [...new Set([term, toBn(term), toEn(term)])];
}

/** The text in pieces, the matching ones marked (case and digit form ignored), for <mark>. */
export function highlight(text: string, terms: string[]): { text: string; hit: boolean }[] {
  const plain = toEn(text).toLowerCase();
  const marks = new Array<boolean>(text.length).fill(false);
  for (const t of terms) {
    const needle = toEn(t).toLowerCase();
    if (!needle) continue;
    for (let at = plain.indexOf(needle); at >= 0; at = plain.indexOf(needle, at + needle.length)) marks.fill(true, at, at + needle.length);
  }
  const out: { text: string; hit: boolean }[] = [];
  for (let i = 0; i < text.length; i++) {
    const last = out.at(-1);
    if (last && last.hit === marks[i]) last.text += text[i];
    else out.push({ text: text[i], hit: marks[i] });
  }
  return out;
}

/** About `size` characters of a long text around its first match ("… text …"), on one line. */
export function snippet(text: string, terms: string[], size = 160): string {
  const flat = text.replace(/\s+/g, " ").trim();
  if (flat.length <= size) return flat;
  const plain = toEn(flat).toLowerCase();
  const hits = terms.map((t) => plain.indexOf(toEn(t).toLowerCase())).filter((i) => i >= 0);
  const first = hits.length ? Math.min(...hits) : 0;
  let start = Math.max(0, Math.min(first - Math.floor(size / 3), flat.length - size));
  if (start > 0) { const sp = flat.indexOf(" ", start); if (sp >= 0 && sp < first) start = sp + 1; }
  const end = Math.min(flat.length, start + size);
  return `${start > 0 ? "… " : ""}${flat.slice(start, end).trim()}${end < flat.length ? " …" : ""}`;
}

/** The site's own pages, and the words that find them (both languages, a few common spellings). */
export const SEARCH_PAGES = {
  notices: { href: "/notices", words: ["নোটিশ", "নোটিস", "বিজ্ঞপ্তি", "notice", "notices"] },
  admission: { href: "/admission", words: ["ভর্তি", "ভর্তির", "admission", "apply", "আবেদন"] },
  teachers: { href: "/teachers", words: ["শিক্ষক", "শিক্ষকমণ্ডলী", "কর্মচারী", "teacher", "teachers", "staff"] },
  committee: { href: "/committee", words: ["কমিটি", "ম্যানেজিং", "গভর্নিং", "সভাপতি", "committee"] },
  facilities: { href: "/facilities", words: ["সুবিধা", "সুবিধাসমূহ", "facility", "facilities"] },
  gallery: { href: "/gallery", words: ["গ্যালারি", "ছবি", "ভিডিও", "gallery", "photo", "photos", "video"] },
  holidays: { href: "/holidays", words: ["ছুটি", "ছুটির", "বন্ধ", "holiday", "holidays", "closed"] }, // T27.4
  results: { href: "/portal/results", words: ["ফলাফল", "রেজাল্ট", "ফল", "result", "results"] },
  routine: { href: "/portal/routine", words: ["রুটিন", "routine", "সময়সূচি"] },
  login: { href: "/login", words: ["লগইন", "login", "প্রবেশ"] },
  contact: { href: "/#site-contact", words: ["যোগাযোগ", "ঠিকানা", "ফোন", "মোবাইল", "ইমেইল", "contact", "address", "phone", "email"] },
} as const;
export type SearchPageKey = keyof typeof SEARCH_PAGES;

/** The pages any of the words names (a word that starts one of the page's words, or the other way). */
export function matchPages(terms: string[], has: (key: SearchPageKey) => boolean): SearchPageKey[] {
  const ts = terms.map((t) => t.toLowerCase());
  return (Object.keys(SEARCH_PAGES) as SearchPageKey[]).filter(
    (k) => has(k) && SEARCH_PAGES[k].words.some((w) => ts.some((t) => w.startsWith(t) || (t.length >= 3 && t.startsWith(w)))),
  );
}
