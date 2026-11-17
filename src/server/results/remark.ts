// A teacher's remark on a result (US-7.3, comment-only assessment): how it is kept. No database
// access, so the browser form can import it.
export const REMARK_MAX = 500;

/** Spaces tidied in each line, at most one empty line in a row, at most REMARK_MAX characters ("" = none). */
export function cleanRemark(raw: string): string {
  return raw
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((l) => l.trim().replace(/[ \t]+/g, " "))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, REMARK_MAX);
}
