// Search-engine text rules (T19.1), no database: a description clipped for Google (about 160
// characters, at a word), the robots line for private pages. Shared by the pages and the tests.
import type { Metadata } from "next";

export const DESCRIPTION_MAX = 160;

/** One line of plain text, at most `max` characters, cut at a word with "…"; empty → null. */
export function clip(text: string | null | undefined, max = DESCRIPTION_MAX): string | null {
  const s = (text ?? "").replace(/\s+/g, " ").trim();
  if (!s) return null;
  if ([...s].length <= max) return s;
  const cut = [...s].slice(0, max - 1).join("");
  const space = cut.lastIndexOf(" ");
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[\s,;:।\-–—]+$/u, "")}…`;
}

/** Pages search engines must not list (logins, panels, private links). */
export const NO_INDEX: Metadata = { robots: { index: false, follow: false } };
