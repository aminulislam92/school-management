// One word for where a school's website stands with Google (T19.6), from its SearchConsoleStatus
// row — the super admin's list and the school's dashboard card say it the same way. No database.
export type SearchState = "onGoogle" | "submitted" | "notVerified" | "error" | "notSubmitted";

export type StatusRow = { submittedAt: Date | null; homeVerdict: string | null; lastError: string | null; lastDownloadedAt?: Date | null } | null;

export function searchState(row: StatusRow): SearchState {
  if (row?.homeVerdict === "PASS") return "onGoogle";
  if (row?.lastError === "notVerified") return "notVerified";
  if (row?.lastError && !row.submittedAt) return "error";
  if (row?.submittedAt) return row.lastError ? "error" : "submitted";
  return "notSubmitted";
}

/** A school may ask again once a day (the platform's job submits anyway). */
export const ASK_AGAIN_MS = 24 * 3600_000;
export const canAskAgain = (askedAt: Date | null, now: Date) => !askedAt || now.getTime() - askedAt.getTime() >= ASK_AGAIN_MS;
