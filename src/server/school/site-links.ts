// What a school's public site footer links to (pure: shared by the settings form, the server and
// the footer):
//   - its map: coordinates ("23.2104, 90.0512"), a full Google Maps link with them (".../@23.21,90.05,15z"
//     or "?q=…"), or a name and address to search ("কদমবাড়ী উচ্চ বিদ্যালয়, রাজৈর, মাদারীপুর").
//     Stored as the text Google Maps searches; a short share link (maps.app.goo.gl) can't be read
//     without opening it, so it is refused with a hint to copy the coordinates instead.
//   - its Facebook page / YouTube channel (https only, those sites only).
//   - government education sites, and the school's own education board (from its profile).
import type { EDUCATION_BOARDS } from "@/server/school-defaults";

export type MapCheck = { ok: true; query: string | null } | { ok: false; error: "mapShortLink" | "mapLink" };

const coords = (lat: string, lng: string) => {
  const a = Number(lat), b = Number(lng);
  return Math.abs(a) <= 90 && Math.abs(b) <= 180 ? `${a},${b}` : null;
};

export function mapQuery(raw: string): MapCheck {
  const s = raw.trim().replace(/\s+/g, " ");
  if (!s) return { ok: true, query: null };
  const plain = /^(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)$/.exec(s);
  if (plain) {
    const q = coords(plain[1], plain[2]);
    return q ? { ok: true, query: q } : { ok: false, error: "mapLink" };
  }
  if (!/^https?:\/\//i.test(s)) return { ok: true, query: s.slice(0, 200) };
  let url: URL;
  try {
    url = new URL(s);
  } catch {
    return { ok: false, error: "mapLink" };
  }
  if (/(^|\.)goo\.gl$/i.test(url.hostname) || url.hostname === "g.co") return { ok: false, error: "mapShortLink" };
  const google = /(^|\.)google\.[a-z.]+$/i.test(url.hostname);
  if (!google || (!url.hostname.startsWith("maps.") && !url.pathname.startsWith("/maps"))) return { ok: false, error: "mapLink" };
  const at = /@(-?\d{1,2}\.\d+),(-?\d{1,3}\.\d+)/.exec(url.pathname);
  const pin = /!3d(-?\d{1,2}\.\d+)!4d(-?\d{1,3}\.\d+)/.exec(url.pathname); // the pinned place itself, more exact than the view
  const found = (pin && coords(pin[1], pin[2])) || (at && coords(at[1], at[2]));
  if (found) return { ok: true, query: found };
  const q = url.searchParams.get("q") ?? url.searchParams.get("query");
  if (q?.trim()) return { ok: true, query: q.trim().slice(0, 200) };
  const place = /\/maps\/place\/([^/]+)/.exec(url.pathname);
  if (place) return { ok: true, query: decodeURIComponent(place[1].replace(/\+/g, " ")).slice(0, 200) };
  return { ok: false, error: "mapLink" };
}

export const mapEmbedUrl = (query: string) => `https://maps.google.com/maps?q=${encodeURIComponent(query)}&z=15&output=embed`;
export const mapOpenUrl = (query: string) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;

const SOCIAL = {
  facebook: /^(www\.|m\.|web\.)?(facebook\.com|fb\.com)$/i,
  youtube: /^(www\.|m\.)?(youtube\.com|youtu\.be)$/i,
};

/** A Facebook page or YouTube channel link: https, that site only, something after the domain. */
export function socialUrl(kind: keyof typeof SOCIAL, raw: string): { ok: true; url: string | null } | { ok: false } {
  const s = raw.trim();
  if (!s) return { ok: true, url: null };
  try {
    const url = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`);
    if (!SOCIAL[kind].test(url.hostname) || url.pathname.length < 2 || s.length > 200) return { ok: false };
    url.protocol = "https:";
    return { ok: true, url: url.toString() };
  } catch {
    return { ok: false };
  }
}

type Board = (typeof EDUCATION_BOARDS)[number];
/** Each education board's own website. */
export const BOARD_SITES: Record<Board, string> = {
  Dhaka: "https://dhakaeducationboard.gov.bd",
  Rajshahi: "https://rajshahieducationboard.gov.bd",
  Cumilla: "https://comillaboard.gov.bd",
  Jashore: "https://jessoreboard.gov.bd",
  Chattogram: "https://bise-ctg.gov.bd",
  Barishal: "https://barisalboard.gov.bd",
  Sylhet: "https://sylhetboard.gov.bd",
  Dinajpur: "https://dinajpureducationboard.gov.bd",
  Mymensingh: "https://mymensingheducationboard.gov.bd",
  Madrasah: "https://bmeb.gov.bd",
  Technical: "https://bteb.gov.bd",
};

/** The "useful links" column: the directorate (madrasah / technical schools get theirs), the ministry, the national portal, the school's board, board results. */
export function usefulLinks(board: string | null): { key: string; href: string; board?: Board }[] {
  const b = board && Object.hasOwn(BOARD_SITES, board) ? (board as Board) : null;
  const directorate =
    b === "Madrasah" ? { key: "dme", href: "https://dme.gov.bd" }
    : b === "Technical" ? { key: "dte", href: "https://techedu.gov.bd" }
    : { key: "dshe", href: "https://dshe.gov.bd" };
  return [
    directorate,
    { key: "moedu", href: "https://moedu.gov.bd" },
    { key: "portal", href: "https://bangladesh.gov.bd" },
    ...(b ? [{ key: "board", href: BOARD_SITES[b], board: b }] : []),
    { key: "results", href: "http://www.educationboardresults.gov.bd" },
  ];
}

/** The platform's credit line ("Developed by diverceit.com"): the text, and a link when it names a website. */
export function creditLink(text: string | null): { text: string; href: string | null } | null {
  if (!text?.trim()) return null;
  const m = /\b((?:https?:\/\/)?(?:[a-z0-9-]+\.)+[a-z]{2,}(?:\/\S*)?)/i.exec(text);
  return { text: text.trim(), href: m ? (/^https?:/i.test(m[1]) ? m[1] : `https://${m[1]}`) : null };
}
